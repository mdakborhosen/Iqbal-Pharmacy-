import React, { useEffect, useRef, useState } from 'react';
import {
  Phone,
  MapPin,
  Clock,
  ShieldCheck,
  Award,
  Sparkles,
  Stethoscope,
  HeartPulse,
  Activity,
  Camera,
  CheckCircle2,
  Calendar,
  Send,
  MessageSquare,
  ChevronRight,
  PhoneCall,
  X,
  Smile,
  Layers,
  Search,
  ExternalLink,
  Check,
  QrCode,
  Bell,
  Megaphone,
  Truck,
  Upload,
  Eye,
  RefreshCw,
  Package,
  Video
} from 'lucide-react';
import QRCode from 'qrcode';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../firebase';
import {
  ClinicalAppointment,
  InvoiceSealType,
  PublicQueueChamberSummary,
  Transaction,
  ShopProfile,
  ShopNotice,
} from '../types';
import { parseTransactionItemsDetailed } from '../data/bdMedicines';
import { InvoiceVerificationModal } from './InvoiceVerificationModal';
import {
  fetchPublicQueueSummary,
  submitPublicAppointment,
  submitPublicDeliveryOrder,
} from '../utils/persistentStorage';
import { CHAMBER_META, DEFAULT_RX_PAD_SETTINGS } from '../utils/rxPadHelpers';

export interface DentalService {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  category: string;
  iconType: string;
  badgeColor: string;
  shortDesc: string;
  detailedDesc: string;
  symptoms: string[];
  procedureSteps: string[];
  benefits: string[];
  duration: string;
  careAdvice: string;
}

export const DENTAL_SERVICES_DATA: DentalService[] = [
  {
    id: 'checkup',
    number: 1,
    title: 'নিয়মিত দাঁতের পরীক্ষা ও পরামর্শ',
    subtitle: 'Regular Dental Checkup & Consultation',
    category: 'মৌলিক ও প্রতিরোধমূলক যত্ন',
    iconType: 'checkup',
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    shortDesc: 'মুখের স্বাস্থ্য সুরক্ষা ও প্রাথমিক অবস্থাতেই রোগ নির্ণয়ে বিশেষজ্ঞ ডেন্টিস্টের চেকআপ ও পরামর্শ।',
    detailedDesc: 'দাঁতের বড় ধরনের সমস্যা হওয়ার আগেই তা সনাক্ত করা সবচেয়ে বুদ্ধিমানের কাজ। নিয়মিত দাঁত ও মাড়ির পরীক্ষায় ক্ষুদ্রাতিক্ষুদ্র ক্ষয়, দাঁতের ফাঁকে খাবার আটকে থাকা, মাড়ির প্রাথমিক রক্তপাত এবং মুখের অভ্যন্তরীণ রোগের লক্ষণ সূক্ষ্মভাবে পরীক্ষা করা হয়।',
    symptoms: [
      'দাঁতে কোনো ব্যথা না থাকলেও প্রতি ৬ মাসে একবার পরীক্ষা',
      'মুখে দুর্গন্ধ বা দাঁতে সূক্ষ্ম কালচে ছোপ লক্ষ্য করলে',
      'ঠাণ্ডা বা গরম খাওয়ার পর হালকা শিরশির অনুভূতি',
      'মাড়িতে লালচে ভাব বা শক্ত খাবার খাওয়ার সময় অস্বস্তি'
    ],
    procedureSteps: [
      'মুখের সম্পূর্ণ দাঁত ও মাড়ির পুঙ্খানুপুঙ্খ ক্লিনিক্যাল পর্যবেক্ষণ',
      'প্রয়োজনীয় ডিজিটাল ডেন্টাল এক্স-রে স্ক্রিনিং',
      'সমস্যার মূল কারণ চিহ্নিতকরণ ও রোগীকে বিস্তারিত অবহিতকরণ',
      'চিকিৎসার সঠিক পরিকল্পনা ও প্রতিরোধমূলক জীবনযাত্রার পরামর্শ'
    ],
    benefits: [
      'ভবিষ্যতে জটিল ও ব্যয়বহুল চিকিৎসা থেকে রেহাই পাওয়া যায়',
      'প্রাথমিক পর্যায়ে দাঁতের ক্যারিজ বা গর্ত সহজেই সারিয়ে তোলা সম্ভব',
      'মুখের সতেজতা ও স্থায়ী মৌখিক সুস্বাস্থ্য বজায় থাকে'
    ],
    duration: '১৫ - ২০ মিনিট',
    careAdvice: 'দিনে দুবার সঠিক নিয়মে ব্রাশ করুন এবং প্রতি ৬ মাস অন্তর নিয়মিত দাঁত পরীক্ষা করান।'
  },
  {
    id: 'scaling',
    number: 2,
    title: 'দাঁত পরিষ্কার (স্কেলিং ও পলিশিং)',
    subtitle: 'Dental Scaling & Polishing',
    category: 'মাড়ি ও এনামেল সুরক্ষা',
    iconType: 'scaling',
    badgeColor: 'bg-teal-50 text-teal-700 border-teal-200',
    shortDesc: 'দাঁতের শক্ত পাথর (টারটার), প্লাক, কালচে দাগ ও মুখের দুর্গন্ধ দূর করে মাড়ির সুস্থতা রক্ষা।',
    detailedDesc: 'নিয়মিত ব্রাশ করার পরেও দাঁতের গোড়ায় লালা ও খাদ্যের কণা জমে শক্ত পাথরে (Calculus) রূপ নেয়। আমাদের আল্ট্রাসনিক স্কেলারের মৃদু কম্পন ও পানির প্রবাহের মাধ্যমে কোনো ক্ষয়রোধ ছাড়াই এই পাথর ও দাগ পুরোপুরি দূর করে দাঁতকে পলিশ করা হয়।',
    symptoms: [
      'ব্রাশ করার সময় মাড়ি দিয়ে রক্ত পড়া',
      'দাঁতের গোড়ায় হলুদ বা বাদামী শক্ত পাথরের স্তর জমা',
      'মুখের দীর্ঘস্থায়ী দুর্গন্ধ যা সাধারণ ব্রাশে যায় না',
      'পান, চা, কফি বা ধূমপানের দাগ দূর করতে'
    ],
    procedureSteps: [
      'আল্ট্রাসনিক স্কেলারের নিখুঁত কম্পন দিয়ে দাঁতের পাথর অপসারণ',
      'মাড়ির গভীরে জমে থাকা ক্ষতিকর প্লাক ও জীবাণু পরিষ্কার',
      'ফাইন পলিশিং পেস্টের সাহায্যে দাঁতের পৃষ্ঠ মসৃণ ও উজ্জ্বল করা',
      'মাড়ির সুরক্ষায় প্রয়োজনীয় মেডিকেটেড মাউথওয়াশ নির্দেশনা'
    ],
    benefits: [
      'মাড়ি থেকে রক্ত পড়া ও মাড়ির ইনফেকশন দ্রুত বন্ধ হয়',
      'দাঁতের এনামেল সুরক্ষিত থাকে ও দাঁতের আয়ুষ্কাল বাড়ে',
      'মুখের স্বাভাবিক উজ্জ্বলতা ও ফ্রেশ শ্বাস ফিরে আসে'
    ],
    duration: '৩০ - ৪০ মিনিট',
    careAdvice: 'স্কেলিংয়ের পর ২ দিন অতিরিক্ত গরম বা অতিরিক্ত ঠাণ্ডা পানীয় পরিহার করুন এবং ডাক্তারের নির্দেশিত মাউথওয়াশ ব্যবহার করুন।'
  },
  {
    id: 'braces',
    number: 3,
    title: 'ব্রেস (দাঁত সোজা করা)',
    subtitle: 'Braces & Orthodontic Teeth Straightening',
    category: 'অর্থোডন্টিক্স ও অ্যালাইনমেন্ট',
    iconType: 'braces',
    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    shortDesc: 'উঁচু-নিচু, খাঁজকাটা, আঁকাবাঁকা ও ফাঁকা দাঁত সোজা ও সুবিন্যস্ত করার সর্বাধুনিক চিকিৎসা।',
    detailedDesc: 'আঁকাবাঁকা বা উঁচু দাঁত শুধু চেহারার সৌন্দর্যই নষ্ট করে না, বরং খাবার চিবানো ও মুখের পরিষ্কার-পরিচ্ছন্নতায় জটিলতা সৃষ্টি করে। অর্থোডন্টিক ব্র্যাকেট ও ওয়্যারের মাধ্যমে ক্রমান্বয়ে নিখুঁত চাপে প্রতিটি দাঁতকে তার স্বাভাবিক সঠিক অবস্থানে ফিরিয়ে আনা হয়।',
    symptoms: [
      'দাঁত একটির ওপর আরেকটি উঠে থাকা (Crowded teeth)',
      'সামনের দাঁত স্বাভাবিকের চেয়ে বেশি উঁচু বা বাইরে বের হওয়া',
      'দাঁতের মাঝে অতিরিক্ত ফাঁকা বা গ্যাপ থাকা',
      'উপরের ও নিচের পাটি দাঁত ঠিকমতো না বসা (Bite problem)'
    ],
    procedureSteps: [
      'দাঁতের ডিজিটাল মাপ, ফটোগ্রাফি ও অর্থোডন্টিক স্টাডি মডেল তৈরি',
      'উচ্চমানের স্টেইনলেস স্টিল বা সিরামিক ব্র্যাকেট দাঁতে স্থাপন',
      'স্পেশালাইজড নিকেল-টাইটানিয়াম মেমোরি ওয়্যার সংযোগ',
      'প্রতি মাসে ফলোআপের মাধ্যমে দাঁতের কাঙ্ক্ষিত মুভমেন্ট পর্যবেক্ষণ'
    ],
    benefits: [
      'চেহারার সামগ্রিক গড়নে এনে দেয় অসাধারণ সামঞ্জস্য ও সৌন্দর্য',
      'সঠিক হাসির মাধ্যমে আত্মবিশ্বাস বহুলাংশে বৃদ্ধি পায়',
      'খাবার চিবানো সহজ হয় ও দাঁতের দীর্ঘস্থায়িত্ব নিশ্চিত হয়'
    ],
    duration: 'মাসিক ফলোআপ (কোর্সের সময়কাল দাঁতের অবস্থার ওপর নির্ভর করে)',
    careAdvice: 'ব্রেস পরা অবস্থায় শক্ত ও আঠালো খাদ্য এড়িয়ে চলুন এবং অর্থোডন্টিক স্পেশাল ব্রাশ ব্যবহার করুন।'
  },
  {
    id: 'cavity',
    number: 4,
    title: 'দাঁতের ক্যাভিটি ও মাড়ির চিকিৎসা',
    subtitle: 'Tooth Cavity & Gum Therapy',
    category: 'সংক্রমণ নিরাময় ও ফিলিং',
    iconType: 'cavity',
    badgeColor: 'bg-rose-50 text-rose-700 border-rose-200',
    shortDesc: 'দাঁতের ক্ষয়রোগ (ক্যাভিটি), গর্ত হওয়া, তীব্র শিরশির অনুভূতি ও ফোলা মাড়ির ফলপ্রসূ চিকিৎসা।',
    detailedDesc: 'দাঁতে মিষ্টি বা অ্যাসিডিক খাদ্যের ব্যাকটেরিয়া থেকে ডেন্টাল ক্যারিজ সৃষ্টি হয়। অবহেলা করলে এটি দ্রুত পাল্প বা স্নায়ু পর্যন্ত ছড়িয়ে তীব্র যন্ত্রণার কারণ হয়ে দাঁড়ায়। আমরা ক্ষতিগ্রস্ত অংশ পরিষ্কার করে মাড়ি ও দাঁতের সার্বিক সুস্থতা পুনরুদ্ধার করি।',
    symptoms: [
      'মিষ্টি বা টক খাবার খেলে দাঁতে তীক্ষ্ণ শিরশির অনুভূতি',
      'দাঁতের উপরিভাগে কালো বা বাদামী ছোট গর্ত লক্ষ্য করা',
      'দাঁতের ফাঁকে খাবার আটকে থাকা ও মাড়ি ফুলে যাওয়া',
      'চাপ দিলে বা চিবানোর সময় মাড়িতে মৃদু ব্যথা'
    ],
    procedureSteps: [
      'সংক্রামিত ও ক্যারিজ আক্রান্ত অংশের সূক্ষ্ম ক্লিনিং',
      'মাড়ির পকেটের অ্যান্টিসেপটিক ওয়াশ ও প্রদাহ নিবারণ',
      'এনামেল ও ডেন্টিন সুরক্ষায় বায়ো-কম্প্যাটিবল সিলিং',
      'প্রয়োজনীয় ক্ষেত্রে চিকিৎসাগত দীর্ঘমেয়াদী প্রেসক্রিপশন'
    ],
    benefits: [
      'রোগের বৃদ্ধি তাৎক্ষণিকভাবে প্রতিহত হয়',
      'ভবিষ্যতে রুট ক্যানাল বা দাঁত তোলার প্রয়োজনীয়তা এড়ানো যায়',
      'ব্যথামুক্ত আরামদায়ক খাবারের নিশ্চয়তা'
    ],
    duration: '২৫ - ৩৫ মিনিট',
    careAdvice: 'খাবার গ্রহণের পর মুখ ভালোভাবে কুলি করুন এবং ডেন্টাল ফ্লস ব্যবহারে যত্নবান হোন।'
  },
  {
    id: 'rct',
    number: 5,
    title: 'রুট ক্যানাল চিকিৎসা (RCT)',
    subtitle: 'Root Canal Treatment (RCT)',
    category: 'দাঁত সংরক্ষণ ও ব্যথাহীন প্রযুক্তি',
    iconType: 'rct',
    badgeColor: 'bg-amber-50 text-amber-700 border-amber-200',
    shortDesc: 'তীব্র ব্যথায় আক্রান্ত বা নষ্ট হয়ে যাওয়া দাঁত না ফেলে রোটারি সিস্টেমে ব্যথাহীন স্থায়ী সংরক্ষণ।',
    detailedDesc: 'দাঁতের ক্ষয় যখন স্নায়ু (Pulp) পর্যন্ত পৌঁছে যায়, তখন তীব্র অসহ্য ব্যথা শুরু হয়। অনেকেই ভুল করে দাঁত তুলে ফেলেন, কিন্তু আধুনিক ডেন্টিস্ট্রিতে রুট ক্যানাল করে দাঁতটিকে আজীবনের জন্য টিকিয়ে রাখা সম্ভব। অত্যাধুনিক রোটারি প্রযুক্তিতে ব্যথাহীনভাবে রুট ক্যানাল সম্পন্ন করা হয়।',
    symptoms: [
      'রাতে বা শুয়ে থাকলে অসহ্য দাঁতের যন্ত্রণা বেড়ে যাওয়া',
      'গরম চা বা খাবার খেলে তীব্র ও দীর্ঘস্থায়ী ব্যথা হওয়া',
      'দাঁতের গোড়ায় ফোড়া হওয়া বা মাড়ি দিয়ে পুঁজ পড়া',
      'অতীতে আঘাত পেয়ে দাঁতের রঙ কালচে বা কালশিটে হয়ে যাওয়া'
    ],
    procedureSteps: [
      'স্থানীয় অসাড়করণ (Local Anesthesia) দ্বারা সম্পূর্ণ ব্যথাহীন করা',
      'সংক্রামিত পাল্প টিস্যু ও স্নায়ু সম্পূর্ণ জীবাণুমুক্তভাবে অপসারণ',
      'ডিজিটাল রোটারি এন্ডোমোটরে ক্যানাল সুনির্দিষ্টভাবে পরিষ্কার ও শেপিং',
      'স্থায়ী গাটা-পার্চা (Gutta-Percha) দিয়ে ক্যানাল সম্পূর্ণ সিল ও বন্ধকরণ'
    ],
    benefits: [
      'আসল দাঁত স্থায়ীভাবে রক্ষা পায় — দাঁত ফেলতে হয় না',
      'তীব্র যন্ত্রণা ও মাড়ির প্রদাহ থেকে চিরতরে মুক্তি',
      'পরবর্তীতে ক্যাপ পরিয়ে সারাজীবন স্বাভাবিকভাবে চিবানো যায়'
    ],
    duration: '১ - ২ টি সংক্ষিপ্ত সিটিং',
    careAdvice: 'রুট ক্যানাল শেষ না হওয়া পর্যন্ত ওই পাশ দিয়ে শক্ত খাবার চিবাবেন না এবং চিকিৎসা শেষে ক্যাপ (ক্রাউন) লাগিয়ে নিন।'
  },
  {
    id: 'crown',
    number: 6,
    title: 'ক্যাপ (ক্রাউন) চিকিৎসা',
    subtitle: 'Dental Cap / Crown Restoration',
    category: 'স্থায়ী প্রোস্থেটিক্স ও সুরক্ষা',
    iconType: 'crown',
    badgeColor: 'bg-sky-50 text-sky-700 border-sky-200',
    shortDesc: 'ভাঙা, দুর্বল বা রুট ক্যানাল করা দাঁতের ওপর নিখুঁত কৃত্রিম স্থায়ী ক্যাপ বা ক্রাউন স্থাপন।',
    detailedDesc: 'রুট ক্যানাল করা বা ভেঙে যাওয়া দাঁত ভঙ্গুর হয়ে যায়। দাঁতের উপরিভাগে মজবুত ও আসল দাঁতের অনুরূপ ক্যাপ পরিয়ে দিলে দাঁতটি পুনরায় পাথর-কঠিন শক্তি অর্জন করে। আমরা পোরসেলিন ও প্রিমিয়াম জিরকোনিয়া ক্যাপ সরবরাহ করি।',
    symptoms: [
      'রুট ক্যানাল সম্পন্ন করার পর দাঁত ভাঙা রোধ করতে',
      'অতিরিক্ত ক্ষয়ে যাওয়া বা অর্ধেক ভেঙে যাওয়া দাঁত মজবুত করতে',
      'দাঁতের অস্বাভাবিক আকার বা বিশ্রী রঙ ঢেকে স্বাভাবিক রূপ দিতে',
      'খাবার চিবানোর শক্তি পুনরায় ফিরে পেতে'
    ],
    procedureSteps: [
      'দাঁতের নিখুঁত প্রিপারেশন ও সুনির্দিষ্ট পরিমাপ গ্রহণ',
      'রোগীর অন্যান্য দাঁতের শেড বা রঙের সাথে হুবহু কালার ম্যাচিং',
      'হাই-টেক ল্যাবে উচ্চমানের ক্রাউন নিখুঁতভাবে তৈরি',
      'স্থায়ী ডেন্টাল সিমেন্টের মাধ্যমে দাঁতের ওপর দৃঢ়ভাবে স্থাপন'
    ],
    benefits: [
      'দাঁত ভেঙে যাওয়ার ঝুঁকি চিরতরে দূর হয়',
      'আসল দাঁতের মতো রঙ, গঠন ও শক্তিমত্তা লাভ করে',
      'দশকের পর দশক স্বাচ্ছন্দ্যে ব্যবহারযোগ্য'
    ],
    duration: '২ টি ভিজিট (মাপ গ্রহণ ও ক্রাউন স্থাপন)',
    careAdvice: 'ক্যাপ পরা দাঁতেও সাধারণ দাঁতের মতোই নিয়মিত ব্রাশ ও পরিষ্কার বজায় রাখুন।'
  },
  {
    id: 'bridge',
    number: 7,
    title: 'ব্রিজ (দাঁত সংযোগ)',
    subtitle: 'Fixed Dental Bridge',
    category: 'স্থায়ী দাঁত প্রতিস্থাপন',
    iconType: 'bridge',
    badgeColor: 'bg-violet-50 text-violet-700 border-violet-200',
    shortDesc: 'এক বা একাধিক হারানো দাঁতের স্থানে অপারেশন ছাড়াই ফিক্সড ব্রিজ সেতুর মাধ্যমে স্থায়ী দাঁত সংযোজন।',
    detailedDesc: 'যদি আপনার একটি বা দুটি দাঁত পড়ে গিয়ে থাকে, তবে পাশের দাঁতের সহায়তা নিয়ে স্থায়ীভাবে ফিক্সড ব্রিজ তৈরি করা হয়। এটি মুখে স্থায়ীভাবে বসে থাকে, খুলতে হয় না এবং প্রাকৃতিক দাঁতের মতো খাবার চিবানোর পূর্ণ তৃপ্তি প্রদান করে।',
    symptoms: [
      'একটি বা একাধিক দাঁত পড়ে গিয়ে খাবার চিবানোতে সমস্যা',
      'দাঁত না থাকার কারণে পাশের দাঁতগুলো হেলে যাওয়া',
      'সামনের দাঁত হারানোর কারণে কথা বলা বা হাসিতে সংকোচ',
      'খোলার ঝামেলাহীন স্থায়ী দাঁতের সমাধান প্রত্যাশা'
    ],
    procedureSteps: [
      'ফাঁকা অংশের পাশের সাপোর্ট দাঁতগুলোর পরীক্ষা ও প্রিপারেশন',
      'ডিজিটাল বা নিখুঁত ইমপ্রেশন ম্যাটেরিয়ালে মাপ গ্রহণ',
      'উন্নত জিরকোনিয়া বা সিরামিক সেতু ল্যাবে কাস্টমাইজড তৈরি',
      'স্থায়ীভাবে মুখে সিল করে সম্পূর্ণ ব্যালান্সড বাইট নিশ্চিতকরণ'
    ],
    benefits: [
      'স্থায়ী ফিক্সড দাঁত — মুখে খোলার কোনো ঝামেলা নেই',
      'চেহারার স্বাভাবিক গঠন বজায় থাকে ও গাল ভেঙে যাওয়া রোধ করে',
      'খাবার ভালোভাবে চিবানো যায় ও হজম শক্তি ঠিক থাকে'
    ],
    duration: '৩ - ৫ কার্যদিবস (২ টি ভিজিট)',
    careAdvice: 'ব্রিজের নিচের অংশ পরিষ্কার রাখতে ইন্টারডেন্টাল ব্রাশ বা সুপার-ফ্লস ব্যবহার করুন।'
  },
  {
    id: 'denture',
    number: 8,
    title: 'ডেনচার (কৃত্রিম দাঁত)',
    subtitle: 'Complete & Partial Dentures',
    category: 'আংশিক ও সম্পূর্ণ কৃত্রিম দাঁত',
    iconType: 'denture',
    badgeColor: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    shortDesc: 'বয়স্ক বা একাধিক দাঁত হারানো প্রিয়জনদের জন্য সম্পূর্ণ অথবা আংশিক আধুনিক আরামদায়ক ডেনচার।',
    detailedDesc: 'বয়সজনিত কারণে বা অন্যান্য সমস্যায় যাদের অনেকগুলো অথবা সম্পূর্ণ পাটির দাঁত নেই, তাদের জন্য কাস্টম-মেড ডেনচার একটি চমৎকার সমাধান। আধুনিক লাইট-ওয়েট ও ফ্লেক্সিবল উপাদানে তৈরি ডেনচার মুখে খুব সুন্দরভাবে বসে এবং স্বাভাবিকভাবে কথা বলা ও খাওয়া নিশ্চিত করে।',
    symptoms: [
      'মুখের সকল বা অধিকাংশ দাঁত পড়ে যাওয়া',
      'খাবার চিবিয়ে খেতে না পারা ও হজমে মারাত্মক সমস্যা হওয়া',
      'দাঁত না থাকার কারণে স্পষ্ট কথা বলতে অসুবিধা হওয়া',
      'মুখের চামড়া কুঁচকে যাওয়া ও বার্ধক্যের ছাপ কমানোর জন্য'
    ],
    procedureSteps: [
      'মাড়ির সুস্থতা পর্যবেক্ষণ ও নিখুঁত প্রাথমিক মাপ গ্রহণ',
      'স্পেশাল ট্রে দিয়ে ফাইন ইমপ্রেশন ও বাইট রেজিস্ট্রেশন',
      'মোমের ট্রায়াল সেটের মাধ্যমে রোগীর হাসির সৌন্দর্য ও ফিটিং যাচাই',
      'চূড়ান্ত পলিশড ডেনচার ডেলিভারি ও ব্যবহারবিধি বুঝিয়ে দেওয়া'
    ],
    benefits: [
      'বয়স্ক মানুষরা সব ধরণের খাবার আনন্দের সাথে খেতে পারেন',
      'মুখ ও গালের আকৃতি তরুণ ও সুন্দর দেখায়',
      'সাশ্রয়ী মূল্যে সম্পূর্ণ মুখের দাঁতের অভাব পূরণ'
    ],
    duration: '৩ - ৪ টি ট্রায়াল সেশন',
    careAdvice: 'রাতে ঘুমানোর সময় ডেনচার পরিষ্কার পানিতে ভিজিয়ে রাখুন এবং সকালে ব্রাশ করে মুখে পরুন।'
  },
  {
    id: 'gum',
    number: 9,
    title: 'মাড়ি / পেরিওডন্টাল চিকিৎসা',
    subtitle: 'Periodontal Gum Treatment',
    category: 'মাড়ির সংক্রমণ ও পাইওরিয়া নিরাময়',
    iconType: 'gum',
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    shortDesc: 'মাড়ির ইনফেকশন, পাইওরিয়া, মাড়ি সরে যাওয়া ও দাঁত নড়ে যাওয়ার গভীর প্রতিরোধমূলক চিকিৎসা।',
    detailedDesc: 'পেরিওডন্টাল রোগ দাঁতের মূল ভিত্তি মাড়ি ও মাড়ির হাড়কে দুর্বল করে দেয়। ফলে ভালো দাঁতও অকালে নড়ে যায় বা পড়ে যায়। আমরা রুট প্ল্যানিং ও সাব-জিঞ্জাইভাল কিউরেটেজের মাধ্যমে মাড়ির গভীরের জীবাণু পরিষ্কার করে মাড়িকে পুনরায় শক্ত করি।',
    symptoms: [
      'মাড়ি ফুলে লাল হওয়া ও সামান্য ছোঁয়াতেই রক্ত পড়া',
      'দাঁত লম্বা দেখানো বা দাঁতের গোড়া থেকে মাড়ি নিচে নেমে যাওয়া',
      'দাঁত কিছুটা নড়বড়ে অনুভূত হওয়া বা মাড়ি দিয়ে পুঁজ বের হওয়া',
      'মুখের অসহনীয় দুর্গন্ধ যা আশেপাশে ছড়ায়'
    ],
    procedureSteps: [
      'পেরিওডন্টাল প্রোব দিয়ে মাড়ির পকেটের গভীরতা পরিমাপ',
      'ডিপ স্কেলিং ও রুট প্ল্যানিং দ্বারা দাঁতের শিকড় মসৃণ করা',
      'অ্যান্টিমাইক্রোবিয়াল মেডিকেশন প্রয়োগ করে ব্যাকটেরিয়া নির্মূল',
      'মাড়ির টিস্যু সুস্থ হওয়ার নিয়মিত পর্যবেক্ষণ ও ট্র্যাকিং'
    ],
    benefits: [
      'দাঁত নড়ে যাওয়া ও অকালে পড়ে যাওয়ার হাত থেকে রক্ষা পায়',
      'মাড়ি মজবুত হয়ে দাঁতকে শক্তভাবে আঁকড়ে ধরে',
      'মুখের স্বাস্থ্য সম্পূর্ণ দুর্গন্ধমুক্ত ও সতেজ হয়ে ওঠে'
    ],
    duration: '৩০ - ৫০ মিনিট',
    careAdvice: 'নরম ব্রাশ দিয়ে হালকা চাপে মাড়ির ম্যাসাজ করুন এবং নিয়মিত হালকা কুসুম গরম পানিতে লবণ দিয়ে কুলকুচি করুন।'
  },
  {
    id: 'filling',
    number: 10,
    title: 'ফিলিং (স্মাইল ডিজাইন / লাইট কিউর)',
    subtitle: 'Light Cure Composite Filling & Smile Design',
    category: 'নান্দনিক রূপ ও লেজার ফিলিং',
    iconType: 'filling',
    badgeColor: 'bg-purple-50 text-purple-700 border-purple-200',
    shortDesc: 'দাঁতের রঙের সাথে হুবহু মিলিয়ে স্থায়ী লাইট কিউর লেজার ফিলিং ও নান্দনিক স্মাইল ডিজাইন।',
    detailedDesc: 'আগের দিনের রূপালী বা কালচে ফিলিংয়ের দিন শেষ। আমরা ব্যবহার করি আন্তর্জাতিক মানের আল্ট্রা-ভায়োলেট লাইট কিউর কম্পোজিট রেজিন। এটি আপনার দাঁতের স্বাভাবিক রঙের সাথে এমনভাবে মিশে যায় যে কেউ বুঝতেই পারবে না দাঁতে কোনো ফিলিং বা মেরামত করা হয়েছে।',
    symptoms: [
      'দাঁতে ছোট বা মাঝারি আকারের গর্ত হওয়া',
      'সামনের দাঁতের কোণা ভেঙে যাওয়া বা চিপ হওয়া',
      'দাঁতের পুরনো কালো অ্যামালগাম ফিলিং পরিবর্তন করতে চাওয়া',
      'সামনের দাঁতের মধ্যবর্তী সূক্ষ্ম ফাঁক প্রাকৃতিক উপায়ে ভরাট করতে'
    ],
    procedureSteps: [
      'দাঁতের ক্ষয়িষ্ণু অংশ সম্পূর্ণ পরিষ্কার করে শেপ তৈরি',
      'বিশেষ এচিং ও বন্ডিং এজেন্ট দিয়ে মাইক্রোস্কোপিক গ্রিপ তৈরি',
      'রঙ মিলিয়ে লেয়ার বাই লেয়ার ন্যানো-কম্পোজিট রেজিন স্থাপন',
      'হাই-পাওয়ার ব্লু লাইট দিয়ে পলিমারাইজেশন ও ফাইন পলিশিং'
    ],
    benefits: [
      'দাঁত দেখতে ১০০% প্রাকৃতিক ও সুন্দর লাগে',
      'তাৎক্ষণিকভাবে শক্ত হয়ে যায়, একই দিনেই স্বাভাবিক খাওয়া সম্ভব',
      'ক্ষয়রোধ করে দাঁতের মূল অংশকে স্থায়ীভাবে সুস্থ রাখে'
    ],
    duration: '২০ - ৩০ মিনিট প্রতি দাঁত',
    careAdvice: 'ফিলিংয়ের পর নিয়মিত দাঁত পরিষ্কার রাখুন এবং দাঁত দিয়ে শক্ত বোতলের ছিপি বা কঠিন বস্তু খোলার চেষ্টা করবেন না।'
  }
];

interface PublicHealthcarePortalProps {
  transactions?: Transaction[];
  shopProfile?: ShopProfile;
  onSendToPurchaseCart?: (
    items: ReturnType<typeof parseTransactionItemsDetailed>,
    partyName?: string
  ) => void;
}

export const PublicHealthcarePortal: React.FC<PublicHealthcarePortalProps> = ({
  transactions = [],
  shopProfile,
  onSendToPurchaseCart,
}) => {
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [verifyInitialQuery, setVerifyInitialQuery] = useState('');
  const [selectedService, setSelectedService] = useState<DentalService | null>(null);
  const [showFlyerModal, setShowFlyerModal] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');

  // Check URL params for QR verification code or patient ID (e.g. ?verify=INV-261020-187)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const verifyParam =
        urlParams.get('verify') ||
        urlParams.get('invoice') ||
        urlParams.get('patientId') ||
        urlParams.get('q');
      if (verifyParam && verifyParam.trim()) {
        setVerifyInitialQuery(verifyParam.trim());
        setIsVerifyModalOpen(true);
      }
    } catch {
      // ignore
    }
  }, []);
  const [targetFacility, setTargetFacility] = useState('ইকবাল ডেন্টাল কেয়ার-১');
  const [patientMessage, setPatientMessage] = useState('');
  const [inquirySent, setInquirySent] = useState(false);

  // Live Scrolling Notice State (Realtime Firestore listener with fallback to shopProfile.notice)
  const [liveNotice, setLiveNotice] = useState<ShopNotice | null>(() => shopProfile?.notice || null);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    try {
      const unsub = onSnapshot(
        doc(db, 'shop_notices', 'live_announcement'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as ShopNotice;
            setLiveNotice(data);
          } else {
            setLiveNotice(shopProfile?.notice || null);
          }
        },
        () => {
          setLiveNotice(shopProfile?.notice || null);
        }
      );
      return () => unsub();
    } catch {
      setLiveNotice(shopProfile?.notice || null);
    }
  }, [shopProfile?.notice]);

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim() || !patientPhone.trim()) return;

    const text = encodeURIComponent(
      `নাম: ${patientName.trim()}\nমোবাইল: ${patientPhone.trim()}\nশাখা: ${targetFacility}\nসমস্যা/পরামর্শ: ${patientMessage.trim() || 'সাধারণ স্বাস্থ্য ও দাঁতের পরামর্শ'}`
    );
    const waUrl = `https://wa.me/8801812358839?text=${text}`;
    setInquirySent(true);
    setTimeout(() => {
      window.location.href = waUrl;
    }, 400);
  };

  const handleBookSpecificService = (service: DentalService) => {
    setSelectedService(null);
    setTargetFacility('ইকবাল ডেন্টাল কেয়ার-১');
    setPatientMessage(`সেবা: ${service.title} (${service.subtitle})`);
    const elem = document.getElementById('contact');
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Helper icon render based on iconType
  const renderServiceIcon = (type: string, className = 'w-6 h-6') => {
    switch (type) {
      case 'checkup':
        return (
          <div className="relative flex items-center justify-center">
            <Search className={className} />
          </div>
        );
      case 'scaling':
        return (
          <div className="relative flex items-center justify-center">
            <Sparkles className={className} />
          </div>
        );
      case 'braces':
        return (
          <div className="relative flex items-center justify-center">
            <Layers className={className} />
          </div>
        );
      case 'cavity':
        return (
          <div className="relative flex items-center justify-center">
            <Activity className={className} />
          </div>
        );
      case 'rct':
        return (
          <div className="relative flex items-center justify-center">
            <ShieldCheck className={className} />
          </div>
        );
      case 'crown':
        return (
          <div className="relative flex items-center justify-center">
            <Award className={className} />
          </div>
        );
      case 'bridge':
        return (
          <div className="relative flex items-center justify-center">
            <div className="flex items-center -space-x-1">
              <span className="w-2.5 h-3.5 bg-current rounded-t-sm opacity-80"></span>
              <span className="w-2.5 h-3.5 bg-current rounded-t-sm font-bold"></span>
              <span className="w-2.5 h-3.5 bg-current rounded-t-sm opacity-80"></span>
            </div>
          </div>
        );
      case 'denture':
        return (
          <div className="relative flex items-center justify-center">
            <Smile className={className} />
          </div>
        );
      case 'gum':
        return (
          <div className="relative flex items-center justify-center">
            <HeartPulse className={className} />
          </div>
        );
      case 'filling':
      default:
        return (
          <div className="relative flex items-center justify-center">
            <Smile className={className} />
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1F1A] text-emerald-50 font-sans selection:bg-[#24CFA4]/30 selection:text-white">
      {/* Top Notification Bar */}
      <div className="bg-[#071511] text-emerald-100 text-xs py-2 px-4 border-b border-emerald-800/60">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#24CFA4] animate-pulse"></span>
            <span className="font-medium text-xs sm:text-sm text-emerald-100">
              ইকবাল হেলথকেয়ার নেটওয়ার্ক · সার্বক্ষণিক আসল ঔষধ ও আধুনিক দন্ত চিকিৎসা সেবা
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <a href="tel:01812358839" className="hover:text-[#45EBBE] flex items-center gap-1.5 transition-colors">
              <PhoneCall className="w-3.5 h-3.5 text-[#45EBBE]" />
              <span>জরুরি হটলাইন: <span className="font-mono tabular-nums">০১৮১২-৩৫৮৮৩৯</span></span>
            </a>
            <span className="hidden md:inline text-emerald-700">|</span>
            <span className="hidden md:inline text-emerald-200/75">সততা ও সেবায় বিশ্বস্ত</span>
          </div>
        </div>
      </div>

      {/* Main Header (Zero admin buttons, purely public) */}
      <header className="sticky top-0 z-40 bg-[#0A1915]/95 backdrop-blur-md border-b border-emerald-800/60 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#24CFA4] text-[#042A21] flex items-center justify-center shadow-md shrink-0">
              <div className="relative flex items-center justify-center">
                <div className="w-5 sm:w-6 h-2 bg-[#042A21] rounded-xs"></div>
                <div className="w-2 h-5 sm:h-6 bg-[#042A21] rounded-xs absolute"></div>
              </div>
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-white tracking-tight leading-tight truncate">
                ইকবাল হেলথকেয়ার
              </h1>
              <p className="text-[11px] font-semibold text-[#45EBBE] truncate">
                ইকবাল ফার্মেসী ও ইকবাল ডেন্টাল কেয়ার (শাখা ১ ও ২)
              </p>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-xs sm:text-sm font-semibold text-emerald-100/80">
            <a href="#pharmacy" className="hover:text-[#45EBBE] transition-colors">ইকবাল ফার্মেসী</a>
            <a href="#dental1" className="hover:text-[#45EBBE] transition-colors">ডেন্টাল কেয়ার-১</a>
            <a href="#dental2" className="hover:text-[#45EBBE] transition-colors">ডেন্টাল কেয়ার-২</a>
            <a href="#dental-services" className="hover:text-[#45EBBE] transition-colors">১০টি বিশেষায়িত সেবা</a>
            <a href="#contact" className="hover:text-[#45EBBE] transition-colors">সিরিয়াল ও যোগাযোগ</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setVerifyInitialQuery('');
                setIsVerifyModalOpen(true);
              }}
              className="px-3 py-2 text-xs font-bold text-[#45EBBE] bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 rounded-xl shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5 text-[#24CFA4]" />
              <span className="hidden sm:inline">ইনভয়েস যাচাই করুন</span>
              <span className="sm:hidden">যাচাই</span>
            </button>
            <a
              href="tel:01812358839"
              className="px-3.5 sm:px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-xl shadow-sm flex items-center gap-1.5 transition-all whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">সরাসরি কল করুন</span>
              <span className="sm:hidden">কল</span>
            </a>
          </div>
        </div>
      </header>

      {/* 1-Line Right-to-Left Scrolling Marquee Notice (হেডিংয়ের নিচে ১ লাইনে ডান দিক থেকে বাম দিকে স্ক্রল করবে) */}
      {liveNotice && liveNotice.isActive && liveNotice.text && liveNotice.text.trim() && (
        <div
          role="marquee"
          aria-live="polite"
          className="bg-amber-400 text-[#042A21] border-b border-amber-500 py-2 sm:py-2.5 px-3 sm:px-4 shadow-xs overflow-hidden select-none"
        >
          <div className="max-w-6xl mx-auto flex items-center gap-3">
            <div className="shrink-0 flex items-center gap-1.5 bg-[#042A21] text-amber-300 px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-black shadow-xs tracking-wide">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
              <Bell className="w-3.5 h-3.5 text-amber-300" />
              <span>জরুরী নোটিশ</span>
            </div>
            <div className="overflow-hidden flex-1 relative whitespace-nowrap">
              <div
                className="animate-marquee-rtl font-bold text-xs sm:text-sm tracking-wide text-[#042A21] inline-block"
                title="কার্সার রাখলে স্ক্রল সাময়িক থামবে"
              >
                {liveNotice.text}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="bg-gradient-to-b from-[#0E241E] via-[#0B1F1A] to-[#0B1F1A] py-10 sm:py-14 border-b border-emerald-800/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#153D32] text-[#45EBBE] text-xs font-bold border border-emerald-700/60 shadow-xs">
              <ShieldCheck className="w-4 h-4 text-[#24CFA4]" />
              <span>ডিজিডিএ অনুমোদিত মডেল ফার্মেসী ও অভিজ্ঞ ডেন্টিস্টের বিশেষায়িত ক্লিনিক</span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight">
              আপনার ও আপনার পরিবারের জন্য বিশ্বস্ত ফার্মেসী ও বিশেষায়িত ডেন্টাল কেয়ার
            </h2>

            <p className="text-xs sm:text-base text-emerald-100/75 leading-relaxed max-w-2xl mx-auto">
              ইকবাল হেলথকেয়ারে আমরা দিচ্ছি শতভাগ আসল ও সংরক্ষিত জীবনরক্ষাকারী ঔষধ, অভিজ্ঞ গ্র্যাজুয়েট দন্ত চিকিৎসকের চিকিৎসা এবং স্বাস্থ্যসেবার অনন্য নিশ্চয়তা।
            </p>

            <div className="pt-3 flex flex-wrap justify-center gap-2.5 sm:gap-3">
              <a
                href="#pharmacy"
                className="px-4 sm:px-5 py-2.5 text-xs font-extrabold rounded-xl bg-[#24CFA4] text-[#042A21] hover:bg-[#1EC097] shadow-sm transition-all"
              >
                ইকবাল ফার্মেসী পরিচিতি
              </a>
              <a
                href="#dental1"
                className="px-4 sm:px-5 py-2.5 text-xs font-bold rounded-xl bg-[#153D32] text-[#45EBBE] hover:bg-[#1B4E40] border border-emerald-700/60 shadow-sm transition-all"
              >
                ইকবাল ডেন্টাল কেয়ার-১
              </a>
              <a
                href="#dental2"
                className="px-4 sm:px-5 py-2.5 text-xs font-bold rounded-xl bg-sky-950/70 text-sky-200 hover:bg-sky-900/70 border border-sky-700/60 shadow-sm transition-all"
              >
                ইকবাল ডেন্টাল কেয়ার-২
              </a>
              <button
                type="button"
                onClick={() => {
                  setVerifyInitialQuery('');
                  setIsVerifyModalOpen(true);
                }}
                className="px-4 sm:px-5 py-2.5 text-xs font-bold rounded-xl bg-[#0E241E] hover:bg-[#153D32] text-white shadow-sm transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-700/60"
              >
                <QrCode className="w-3.5 h-3.5 text-[#45EBBE]" />
                <span>ইনভয়েস যাচাই করুন</span>
              </button>
              <a
                href="#dental-services"
                className="px-4 sm:px-5 py-2.5 text-xs font-bold rounded-xl bg-[#153D32] text-white hover:bg-[#1B4E40] border border-emerald-700/60 shadow-sm transition-all flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#45EBBE]" />
                <span>১০টি ডেন্টাল সেবা দেখুন</span>
              </a>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mt-10">
            <div className="bg-[#112620] p-4 rounded-2xl border border-emerald-800/50 text-center">
              <div className="w-9 h-9 mx-auto mb-2 rounded-xl bg-[#153D32] border border-emerald-700/60 text-[#45EBBE] flex items-center justify-center font-bold">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <p className="text-sm sm:text-base font-black text-white">১০০% আসল ঔষধ</p>
              <p className="text-[11px] text-emerald-200/70">DGDA লাইসেন্সকৃত কোম্পানি</p>
            </div>
            <div className="bg-[#112620] p-4 rounded-2xl border border-emerald-800/50 text-center">
              <div className="w-9 h-9 mx-auto mb-2 rounded-xl bg-sky-950/60 border border-sky-700/60 text-sky-300 flex items-center justify-center font-bold">
                <Stethoscope className="w-5 h-5" />
              </div>
              <p className="text-sm sm:text-base font-black text-white">অভিজ্ঞ ডেন্টিস্ট</p>
              <p className="text-[11px] text-emerald-200/70">আধুনিক ব্যথাহীন চিকিৎসা</p>
            </div>
            <div className="bg-[#112620] p-4 rounded-2xl border border-emerald-800/50 text-center">
              <div className="w-9 h-9 mx-auto mb-2 rounded-xl bg-amber-950/50 border border-amber-700/60 text-amber-300 flex items-center justify-center font-bold">
                <Clock className="w-5 h-5" />
              </div>
              <p className="text-sm sm:text-base font-black text-white">সঠিক সময়সূচী</p>
              <p className="text-[11px] text-emerald-200/70">প্রতিদিন নির্ধারিত শিফটে সেবা</p>
            </div>
            <div className="bg-[#112620] p-4 rounded-2xl border border-emerald-800/50 text-center">
              <div className="w-9 h-9 mx-auto mb-2 rounded-xl bg-[#153D32] border border-emerald-700/60 text-[#24CFA4] flex items-center justify-center font-bold">
                <HeartPulse className="w-5 h-5" />
              </div>
              <p className="text-sm sm:text-base font-black text-white">২টি ডেন্টাল শাখা</p>
              <p className="text-[11px] text-emerald-200/70">চন্দ্রগঞ্জ ও ওদারহাট নোয়াখালী</p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Institutions Showcase */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-12">

        {/* 1. Iqbal Pharmacy */}
        <section id="pharmacy" className="scroll-mt-20">
          <div className="bg-[#112620] rounded-2xl border border-emerald-800/60 shadow-lg overflow-hidden">
            <div className="bg-[#0E241E] border-b border-emerald-800/60 text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#153D32] border border-emerald-700/60 text-[#45EBBE] text-xs font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#24CFA4]" />
                  <span>লাইসেন্সধারী মডেল ফার্মেসী</span>
                </div>
                <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-white">ইকবাল ফার্মেসী</h3>
                <p className="text-xs sm:text-sm text-emerald-200/80">
                  সর্বাধিক ঔষধের সমৃদ্ধ স্টক, সঠিক তাপমাত্রা নিয়ন্ত্রণ ও বিশ্বস্ত ফার্মাসিউটিক্যাল সেবা
                </p>
              </div>
              <div className="shrink-0 bg-[#0A1915] text-white px-4 py-2.5 rounded-xl border border-emerald-700/60 text-center">
                <span className="block text-[11px] text-[#45EBBE] font-bold uppercase tracking-wider">প্রতিদিনের সেবার সময়</span>
                <span className="text-sm sm:text-base font-black text-white">
                  সকাল ৮টা থেকে দুপুর ১টা এবং বিকাল ৩টা থেকে রাত ১০টা
                </span>
              </div>
            </div>

            <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-4">
                <h4 className="text-base font-bold text-white border-b border-emerald-800/50 pb-2">আমাদের ফার্মেসীর বৈশিষ্ট্য ও সুবিধাসমূহ</h4>
                <ul className="space-y-3 text-xs sm:text-sm text-emerald-100/85">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#24CFA4] shrink-0 mt-0.5" />
                    <span><strong className="text-white">২১,০০০+ অনুমোদিত ঔষধের ক্যাটালগ:</strong> স্কয়ার, বেক্সিমকো, ইনসেপ্টা, রেনাটা, অপসোনিনসহ সকল শীর্ষ কোম্পানির ঔষধ।</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#24CFA4] shrink-0 mt-0.5" />
                    <span><strong className="text-white">শীতাতপ নিয়ন্ত্রিত স্টোরেজ:</strong> ইনসুলিন, ভ্যাকসিন ও জীবনরক্ষাকারী ইনজেকশন সঠিক কুল চেইনে সংরক্ষিত।</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#24CFA4] shrink-0 mt-0.5" />
                    <span><strong className="text-white">ডিজিটাল ক্যাশ মেমো:</strong> প্রতিটি ক্রয়ে স্বচ্ছ দাম ও বিস্তারিত ভাউচার প্রিন্ট সুবিধা।</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#24CFA4] shrink-0 mt-0.5" />
                    <span><strong className="text-white">প্রেসক্রিপশন পরামর্শ:</strong> ঔষধ সেবনের সঠিক নিয়ম ও ডোজ বিষয়ক অভিজ্ঞ পরামর্শ।</span>
                  </li>
                </ul>
              </div>

              <div className="space-y-4 bg-[#0E241E] p-5 rounded-2xl border border-emerald-800/50">
                <h4 className="text-base font-bold text-white border-b border-emerald-800/50 pb-2">ফার্মেসী যোগাযোগের ঠিকানা ও তথ্য</h4>
                <div className="space-y-3 text-xs sm:text-sm text-emerald-100/85">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">ঠিকানা:</strong>
                      <span className="text-amber-300 font-bold">নতুনহাট, দক্ষিণ বাজার, চন্দ্রগঞ্জ, লক্ষ্মীপুর।</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Phone className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">ফোন / মোবাইল:</strong>
                      <a href="tel:01812358839" className="text-[#45EBBE] font-black font-mono hover:underline text-sm">০১৮১২-৩৫৮৮৩৯</a>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">সেবার সময়:</strong>
                      <span className="text-amber-300 font-bold">সকাল ৮টা থেকে দুপুর ১টা এবং বিকাল ৩টা থেকে রাত ১০টা</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">ড্রাগ লাইসেন্স নম্বর:</strong>
                      <span className="text-rose-300 font-black text-base tracking-wide font-mono">LP-3577</span>
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <a
                    href="tel:01812358839"
                    className="w-full py-2.5 px-4 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>ফার্মেসীতে সরাসরি কল দিন</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Iqbal Dental Care - Branch 1 */}
        <section id="dental1" className="scroll-mt-20">
          <div className="bg-[#112620] rounded-2xl border border-emerald-800/60 shadow-lg overflow-hidden">
            <div className="bg-[#0E241E] border-b border-emerald-800/60 text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#153D32] border border-emerald-700/60 text-[#45EBBE] text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-[#24CFA4]" />
                  <span>শাখা ১ · বিশেষজ্ঞ ডেন্টাল ক্লিনিক</span>
                </div>
                <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-white">ইকবাল ডেন্টাল কেয়ার-১</h3>
                <p className="text-xs sm:text-sm text-emerald-200/80">
                  আধুনিক ডিজিটাল প্রযুক্তিতে নিখুঁত ও আরামদায়ক দাঁতের সব ধরনের চিকিৎসা
                </p>
              </div>
              <div className="shrink-0 bg-[#0A1915] text-white px-4 py-2.5 rounded-xl border border-emerald-700/60 text-center">
                <span className="block text-[11px] text-[#45EBBE] font-bold uppercase tracking-wider">শাখা-১ চেম্বার সময়</span>
                <span className="text-xs sm:text-sm font-black text-amber-300 block">
                  সকাল ৮টা থেকে ১০টা এবং মাগরিবের নামাজের পর থেকে রাত ১০টা
                </span>
                <span className="text-xs font-black text-[#45EBBE] block">শুক্রবার সারাদিন</span>
              </div>
            </div>

            <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2">
                  <h4 className="text-base font-bold text-white">ডেন্টাল কেয়ার-১ এর বিশেষায়িত সেবাসমূহ</h4>
                  <a href="#dental-services" className="text-xs text-[#45EBBE] font-bold hover:underline">
                    ১০টি সেবাই দেখুন →
                  </a>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'scaling') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-[#24CFA4] hover:bg-[#153D32]/60 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-[#45EBBE] transition-colors">১. স্কেলিং ও পলিশিং</strong>
                      <span className="text-[10px] bg-[#153D32] text-[#45EBBE] px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">দাঁতের পাথর ও দুর্গন্ধ দূর করে মাড়ির সুস্থতা রক্ষা।</span>
                  </div>
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'rct') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-[#24CFA4] hover:bg-[#153D32]/60 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-[#45EBBE] transition-colors">২. রুট ক্যানাল চিকিৎসা</strong>
                      <span className="text-[10px] bg-[#153D32] text-[#45EBBE] px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">অত্যাধুনিক রোটারি সিস্টেমে দাঁত না ফেলে ব্যথাহীন সংরক্ষণ।</span>
                  </div>
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'crown') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-[#24CFA4] hover:bg-[#153D32]/60 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-[#45EBBE] transition-colors">৩. ক্যাপ ও ক্রাউন</strong>
                      <span className="text-[10px] bg-[#153D32] text-[#45EBBE] px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">জিরকোনিয়া ও সিরামিক ক্যাপে স্থায়ী দাঁত পুনরুদ্ধার।</span>
                  </div>
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'braces') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-[#24CFA4] hover:bg-[#153D32]/60 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-[#45EBBE] transition-colors">৪. ব্রেস (দাঁত সোজা করা)</strong>
                      <span className="text-[10px] bg-[#153D32] text-[#45EBBE] px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">উঁচু-নিচু ও ফাঁকা দাঁত সোজা ও সুন্দর করার চিকিৎসা।</span>
                  </div>
                </div>
                <div className="p-3 bg-amber-950/35 border border-amber-700/60 rounded-xl flex items-center justify-between">
                  <span className="text-xs text-amber-200 font-semibold">
                    * উভয় ডেন্টাল শাখায় ১০টি বিশেষায়িত সেবাই সমান দক্ষতায় দেওয়া হয়।
                  </span>
                  <a href="#dental-services" className="text-xs font-bold text-amber-300 underline shrink-0 ml-2">
                    সকল সেবা বিস্তারিত
                  </a>
                </div>
              </div>

              <div className="space-y-4 bg-[#0E241E] p-5 rounded-2xl border border-emerald-800/50">
                <h4 className="text-base font-bold text-white border-b border-emerald-800/50 pb-2">চেম্বার ও সিরিয়াল গ্রহণের তথ্য</h4>
                <div className="space-y-3 text-xs sm:text-sm text-emerald-100/85">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">শাখা ১ ঠিকানা:</strong>
                      <span className="text-amber-300 font-bold">নতুনহাট, দক্ষিণ বাজার, চন্দ্রগঞ্জ, লক্ষ্মীপুর</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Stethoscope className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">চিকিৎসক:</strong>
                      <p className="text-rose-300 font-bold">ডেন্টিস্ট:- ইকবাল মাহমুদ</p>
                      <p className="text-emerald-200/70 text-xs leading-relaxed">
                        ডি.এম.টি.ডি (ডেন্টাল), এল.এম.এ.এফ (ঢাকা), আর.এম.পি (ঢাকা), ফার্মাসিস্ট, ওরাল এন্ড ডেন্টাল টেকনোলজিস্ট
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">রোগী দেখার সময়:</strong>
                      <span className="text-amber-300 font-bold block">
                        সকাল ৮টা-১০টা এবং মাগরিবের নামাজের পর থেকে রাত ১০টা।
                      </span>
                      <span className="text-[#45EBBE] font-bold block">শুক্রবার সারাদিন</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Phone className="w-4 h-4 text-[#45EBBE] shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">সিরিয়াল বুকিং:</strong>
                      <a href="tel:01812358839" className="text-[#45EBBE] font-black font-mono hover:underline text-sm">০১৮১২-৩৫৮৮৩৯</a>
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <a
                    href="tel:01812358839"
                    className="w-full py-2.5 px-4 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>শাখা-১ সিরিয়াল দিতে কল করুন</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Iqbal Dental Care - Branch 2 (Odarhat) */}
        <section id="dental2" className="scroll-mt-20">
          <div className="bg-[#112620] rounded-2xl border border-emerald-800/60 shadow-lg overflow-hidden">
            <div className="bg-[#0E241E] border-b border-emerald-800/60 text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-950/70 border border-sky-700/60 text-sky-200 text-xs font-semibold">
                  <Award className="w-3.5 h-3.5 text-sky-300" />
                  <span>শাখা ২ · বিশেষজ্ঞ ডেন্টাল ক্লিনিক</span>
                </div>
                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-white">ইকবাল ডেন্টাল কেয়ার-২</h3>
                  <span className="text-sm font-semibold text-sky-300">(ওদারহাট ডেন্টাল কেয়ার)</span>
                </div>
                <p className="text-xs sm:text-sm text-emerald-200/80">
                  দাঁতের সৌন্দর্য বর্ধন, আঁকাবাঁকা দাঁত সোজা করা ও বিশেষায়িত শিশু দন্ত চিকিৎসা
                </p>
              </div>
              <div className="shrink-0 bg-[#0A1915] text-white px-4 py-2.5 rounded-xl border border-sky-700/60 text-center">
                <span className="block text-[11px] text-sky-300 font-bold uppercase tracking-wider">শাখা-২ চেম্বার সময়</span>
                <span className="text-xs sm:text-sm font-black text-amber-300 block">
                  সকাল ১০টা থেকে মাগরিবের নামাজের পূর্বে পর্যন্ত
                </span>
                <span className="text-xs font-black text-rose-300 block">শুক্রবার বন্ধ</span>
              </div>
            </div>

            <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2">
                  <h4 className="text-base font-bold text-white">ডেন্টাল কেয়ার-২ এর বিশেষ সুবিধাসমূহ</h4>
                  <a href="#dental-services" className="text-xs text-sky-300 font-bold hover:underline">
                    ১০টি সেবাই দেখুন →
                  </a>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'braces') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-sky-400 hover:bg-sky-950/30 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-sky-300 transition-colors">১. অর্থোডন্টিক ব্রেসেস</strong>
                      <span className="text-[10px] bg-sky-950/70 text-sky-200 px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">উঁচু-নিচু ও ফাঁকা দাঁত সোজা ও সুন্দর করার আধুনিক চিকিৎসা।</span>
                  </div>
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'filling') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-sky-400 hover:bg-sky-950/30 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-sky-300 transition-colors">২. স্মাইল ডিজাইন ও ফিলিং</strong>
                      <span className="text-[10px] bg-sky-950/70 text-sky-200 px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">দাঁতের রঙের সাথে মিলিয়ে নিখুঁত ও স্থায়ী লেজার ফিলিং।</span>
                  </div>
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'bridge') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-sky-400 hover:bg-sky-950/30 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-sky-300 transition-colors">৩. ব্রিজ (দাঁত সংযোগ)</strong>
                      <span className="text-[10px] bg-sky-950/70 text-sky-200 px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">স্থায়ী সেতু সংযোগের মাধ্যমে কৃত্রিম নিখুঁত দাঁত স্থাপন।</span>
                  </div>
                  <div
                    onClick={() => setSelectedService(DENTAL_SERVICES_DATA.find(s => s.id === 'denture') || null)}
                    className="p-3 bg-[#0E241E] border border-emerald-800/60 rounded-xl hover:border-sky-400 hover:bg-sky-950/30 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white font-bold group-hover:text-sky-300 transition-colors">৪. ডেনচার (কৃত্রিম দাঁত)</strong>
                      <span className="text-[10px] bg-sky-950/70 text-sky-200 px-1.5 py-0.5 rounded">ক্লিক করুন</span>
                    </div>
                    <span className="text-emerald-200/75 text-xs">বয়স্ক ও একাধিক দাঁত হারানোদের জন্য আরামদায়ক ডেনচার।</span>
                  </div>
                </div>
                <div className="p-3 bg-[#153D32]/60 border border-emerald-700/60 rounded-xl flex items-center justify-between">
                  <span className="text-xs text-[#45EBBE] font-semibold">
                    * উভয় ডেন্টাল ক্লিনিকের সকল সেবা ও মান হুবহু এক এবং সমান যত্নশীল।
                  </span>
                  <a href="#dental-services" className="text-xs font-bold text-white underline shrink-0 ml-2">
                    সকল সেবা বিস্তারিত
                  </a>
                </div>
              </div>

              <div className="space-y-4 bg-[#0E241E] p-5 rounded-2xl border border-emerald-800/50">
                <h4 className="text-base font-bold text-white border-b border-emerald-800/50 pb-2">শাখা ২ চেম্বার ও যোগাযোগের তথ্য</h4>
                <div className="space-y-3 text-xs sm:text-sm text-emerald-100/85">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">শাখা ২ ঠিকানা:</strong>
                      <span className="text-amber-300 font-bold">
                        ওদারহাট, দক্ষিণ বাজার, ইউনিয়ন পরিষদ রোড (পানা মিয়া স্কুল গেইট), সদর, নোয়াখালী।
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Stethoscope className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">কনসালট্যান্ট ডেন্টিস্ট:</strong>
                      <p className="text-rose-300 font-bold">ডেন্টিস্ট:- ইকবাল মাহমুদ</p>
                      <p className="text-emerald-200/70 text-xs leading-relaxed">
                        ডি.এম.টি.ডি (ডেন্টাল), এল.এম.এ.এফ (ঢাকা), আর.এম.পি (ঢাকা), ফার্মাসিস্ট, ওরাল এন্ড ডেন্টাল টেকনোলজিস্ট
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">রোগী দেখার সময়:</strong>
                      <span className="text-amber-300 font-bold block">
                        সকাল ১০টা থেকে মাগরিবের নামাজের পূর্বে পর্যন্ত।
                      </span>
                      <span className="text-rose-300 font-bold block">শুক্রবার বন্ধ।</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Phone className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-white">সরাসরি বুকিং নম্বর:</strong>
                      <a href="tel:01812358839" className="text-sky-300 font-black font-mono hover:underline text-sm">০১৮১২-৩৫৮৮৩৯</a>
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <a
                    href="tel:01812358839"
                    className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>শাখা-২ সিরিয়াল দিতে কল করুন</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Complete 10 Dental Services Showcase */}
        <section id="dental-services" className="scroll-mt-20">
          <div className="bg-[#112620] text-white rounded-3xl p-6 sm:p-10 shadow-xl border border-emerald-800/60">
            <div className="text-center max-w-3xl mx-auto space-y-3 mb-10">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#153D32] text-[#45EBBE] text-xs font-bold border border-emerald-700/60">
                <Sparkles className="w-4 h-4 text-[#24CFA4]" />
                <span>সুস্থ দাঁত সুন্দর হাসি · আপনার সুন্দর হাসি আমার সেবা আপনার পাশে</span>
              </div>
              <h3 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                ইকবাল ডেন্টাল কেয়ার — আমাদের সেবাসমূহ
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100/75 leading-relaxed">
                আপনার ও আপনার পরিবারের দাঁতের সার্বিক সেবায় আমরা আছি সবসময়। ডেন্টাল ক্লিনিক ১ ও ২ উভয় শাখাতেই এই ১০টি বিশেষায়িত চিকিৎসা প্রদান করা হয়।
              </p>
              <div className="pt-1 flex items-center justify-center gap-2">
                <span className="text-xs bg-[#153D32] text-[#45EBBE] px-3 py-1 rounded-full border border-emerald-700/60">
                  নির্দিষ্ট সেবার ওপর ক্লিক করে সম্পূর্ণ বিস্তারিত বিবরণ জানুন
                </span>
              </div>
            </div>

            {/* Flyer Banner Card & Official Poster Access */}
            <div className="mb-10 bg-[#0E241E] rounded-2xl p-5 border border-emerald-800/60 flex flex-col md:flex-row items-center justify-between gap-5">
              <div className="flex items-center gap-4">
                <div className="w-16 h-20 rounded-xl overflow-hidden border-2 border-[#24CFA4] shadow-md shrink-0 bg-[#0A1915]">
                  <img
                    src="/assets/aistudio/IMG_20261026_205134_fce5fa9c.jpg"
                    alt="ইকবাল ডেন্টাল কেয়ার অফিসিয়াল ফ্লায়ার"
                    className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                    onClick={() => setShowFlyerModal(true)}
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] font-bold tracking-wider text-[#45EBBE] uppercase">অফিসিয়াল ব্যানার ও লিফলেট</span>
                  <h4 className="text-base sm:text-lg font-black text-white">
                    ইকবাল ডেন্টাল কেয়ার পোস্টার ও গাইড
                  </h4>
                  <p className="text-xs text-emerald-200/75">
                    আধুনিক প্রযুক্তিতে নির্ভুল ও নিরাপদ চিকিৎসা, ব্যথামুক্ত সেবা এবং সাশ্রয়ী মূল্য।
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowFlyerModal(true)}
                  className="px-4 py-2 text-xs font-extrabold bg-[#24CFA4] text-[#042A21] hover:bg-[#1EC097] rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>সম্পূর্ণ ব্যানার বড় করে দেখুন</span>
                </button>
                <a
                  href="tel:01812358839"
                  className="px-4 py-2 text-xs font-bold bg-[#153D32] hover:bg-[#1B4E40] text-[#45EBBE] border border-emerald-700/60 rounded-xl shadow-sm transition-all flex items-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>কল: ০১৮১২-৩৫৮৮৩৯</span>
                </a>
              </div>
            </div>

            {/* 10 Distinct Service Cards (Grid) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {DENTAL_SERVICES_DATA.map((service) => (
                <div
                  key={service.id}
                  onClick={() => setSelectedService(service)}
                  className="bg-[#0E241E] hover:bg-[#153D32] rounded-2xl p-4 text-emerald-50 border border-emerald-800/60 hover:border-[#24CFA4] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col justify-between group"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="w-7 h-7 rounded-full bg-[#153D32] text-[#45EBBE] font-black font-mono text-xs flex items-center justify-center border border-emerald-700/60 group-hover:bg-[#24CFA4] group-hover:text-[#042A21] transition-colors">
                        {service.number}
                      </span>
                      <div className="w-8 h-8 rounded-xl bg-[#0A1915] border border-emerald-800/60 text-[#45EBBE] flex items-center justify-center group-hover:scale-110 transition-transform">
                        {renderServiceIcon(service.iconType, 'w-4 h-4')}
                      </div>
                    </div>

                    <div>
                      <h4 className="text-sm font-black text-white group-hover:text-[#45EBBE] transition-colors leading-snug">
                        {service.title}
                      </h4>
                      <p className="text-[10px] text-emerald-200/60 line-clamp-1 mt-0.5">
                        {service.subtitle}
                      </p>
                    </div>

                    <p className="text-[11px] text-emerald-100/75 leading-relaxed line-clamp-3">
                      {service.shortDesc}
                    </p>
                  </div>

                  <div className="pt-3 mt-3 border-t border-emerald-800/50 flex items-center justify-between text-[11px] font-bold text-[#45EBBE]">
                    <span>বিস্তারিত দেখুন</span>
                    <ChevronRight className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              ))}
            </div>

            {/* Special Highlight Box */}
            <div className="mt-8 pt-8 border-t border-emerald-800/60 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#0E241E] p-4 rounded-2xl border border-emerald-800/50 space-y-1.5">
                <div className="flex items-center gap-2 text-[#45EBBE] font-bold text-xs">
                  <Check className="w-4 h-4 text-[#24CFA4]" />
                  <span>ক্যাপ ও ব্রিজ বিশেষজ্ঞ সেবা</span>
                </div>
                <p className="text-xs text-emerald-100/80 leading-relaxed">
                  ডেন্টাল ক্যাপ (ক্রাউন) ও ডেন্টাল ব্রিজ (দাঁত সংযোগ) অত্যন্ত নিখুঁত ও ন্যাচারাল ফিনিশিংয়ে তৈরি করা হয়।
                </p>
              </div>

              <div className="bg-[#0E241E] p-4 rounded-2xl border border-emerald-800/50 space-y-1.5">
                <div className="flex items-center gap-2 text-[#45EBBE] font-bold text-xs">
                  <Check className="w-4 h-4 text-[#24CFA4]" />
                  <span>আধুনিক ও সম্পূর্ণ পরিষ্কার-পরিচ্ছন্ন ক্লিনিক</span>
                </div>
                <p className="text-xs text-emerald-100/80 leading-relaxed">
                  ১০০% অটোক্লেভ জীবাণুমুক্ত যন্ত্রপাতি ও আন্তর্জাতিক মানের স্বাস্থ্যবিধি মেনে প্রতিটি চিকিৎসা পরিচালনা।
                </p>
              </div>

              <div className="bg-[#0E241E] p-4 rounded-2xl border border-emerald-800/50 space-y-1.5">
                <div className="flex items-center gap-2 text-[#45EBBE] font-bold text-xs">
                  <Check className="w-4 h-4 text-[#24CFA4]" />
                  <span>ব্যথামুক্ত চিকিৎসা ও সাশ্রয়ী মূল্য</span>
                </div>
                <p className="text-xs text-emerald-100/80 leading-relaxed">
                  মৃদু অসাড়করণ পদ্ধতিতে ব্যথাহীন ডেন্টাল ট্রিটমেন্ট এবং সাধারণ মানুষের সাধ্যের মধ্যে ন্যায্য মূল্য।
                </p>
              </div>
            </div>

          </div>
        </section>

        {/* 4A. Live Serial Queue Tracker & Online / Telehealth Booking */}
        <section id="live-serial" className="scroll-mt-20">
          <PublicLiveQueueAndBookingCard shopProfile={shopProfile} />
        </section>

        {/* 4B. Home Delivery & Online Prescription Medicine Order */}
        <section id="home-delivery" className="scroll-mt-20">
          <PublicHomeDeliveryCard />
        </section>

        {/* 5. Online Appointment & Consultation Inquiry Form */}
        <section id="contact" className="scroll-mt-20">
          <div className="bg-[#112620] text-white rounded-2xl p-6 sm:p-10 shadow-lg border border-emerald-800/60">
            <div className="max-w-2xl mx-auto space-y-6">
              <div className="text-center space-y-2">
                <span className="px-3 py-1 rounded-full bg-[#153D32] text-[#45EBBE] text-xs font-semibold border border-emerald-700/60">
                  অনলাইন অনুসন্ধান ও সরাসরি সিরিয়াল বুকিং
                </span>
                <h3 className="text-xl sm:text-3xl font-black text-white">
                  ডাক্তার দেখাতে বা পরামর্শ নিতে তথ্য দিন
                </h3>
                <p className="text-xs sm:text-sm text-emerald-200/75">
                  নিচের ফর্মটি পূরণ করে পাঠান। আমাদের টিম অতি দ্রুত আপনার সাথে ফোনে বা হোয়াটসঅ্যাপে যোগাযোগ করে সিরিয়াল নিশ্চিত করবে।
                </p>
              </div>

              {inquirySent && (
                <div className="p-4 bg-[#153D32] border border-[#24CFA4]/60 text-[#45EBBE] text-xs rounded-xl flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#24CFA4] shrink-0" />
                  <span>ধন্যবাদ! আপনার বার্তা সরাসরি পাঠানো হয়েছে। শীঘ্রই কল দেওয়া হবে।</span>
                </div>
              )}

              <form onSubmit={handleInquirySubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-emerald-100 mb-1">
                      রোগীর নাম *
                    </label>
                    <input
                      type="text"
                      required
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="যেমন: মোহাম্মদ রাশেদ"
                      className="w-full px-3.5 py-2.5 text-xs bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white placeholder-emerald-300/40 focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-emerald-100 mb-1">
                      মোবাইল নম্বর *
                    </label>
                    <input
                      type="tel"
                      required
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                      placeholder="018XXXXXXXX"
                      className="w-full px-3.5 py-2.5 text-xs bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white placeholder-emerald-300/40 focus:outline-none focus:border-[#24CFA4] font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-emerald-100 mb-1">
                      কোন প্রতিষ্ঠানে সেবা নিতে চান?
                    </label>
                    <select
                      value={targetFacility}
                      onChange={(e) => setTargetFacility(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white focus:outline-none focus:border-[#24CFA4]"
                    >
                      <option value="ইকবাল ফার্মেসী">ইকবাল ফার্মেসী (চন্দ্রগঞ্জ, লক্ষ্মীপুর)</option>
                      <option value="ইকবাল ডেন্টাল কেয়ার-১">ইকবাল ডেন্টাল কেয়ার-১ (চন্দ্রগঞ্জ, লক্ষ্মীপুর)</option>
                      <option value="ইকবাল ডেন্টাল কেয়ার-২">ইকবাল ডেন্টাল কেয়ার-২ (ওদারহাট, নোয়াখালী)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-emerald-100 mb-1">
                      সমস্যার বিবরণ বা সেবার নাম
                    </label>
                    <input
                      type="text"
                      value={patientMessage}
                      onChange={(e) => setPatientMessage(e.target.value)}
                      placeholder="যেমন: স্কেলিং / রুট ক্যানাল / দাঁতে ব্যথা"
                      className="w-full px-3.5 py-2.5 text-xs bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white placeholder-emerald-300/40 focus:outline-none focus:border-[#24CFA4]"
                    />
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                  <button
                    type="submit"
                    className="w-full sm:flex-1 py-3 px-6 text-xs font-extrabold bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>হোয়াটসঅ্যাপে সরাসরি সিরিয়াল বুকিং পাঠান</span>
                  </button>
                  <a
                    href="tel:01812358839"
                    className="w-full sm:w-auto py-3 px-5 text-xs font-bold bg-[#0E241E] hover:bg-[#153D32] text-white border border-emerald-700/60 rounded-xl transition-all flex items-center justify-center gap-2"
                  >
                    <Phone className="w-4 h-4 text-[#45EBBE]" />
                    <span>সরাসরি কল: ০১৮১২-৩৫৮৮৩৯</span>
                  </a>
                </div>
              </form>
            </div>
          </div>
        </section>

      </div>

      {/* Detailed Service Modal Dialog */}
      {selectedService && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#112620] rounded-2xl max-w-xl w-full shadow-2xl border border-emerald-800/60 overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200 text-emerald-50">
            <div className="bg-[#0A1915] border-b border-emerald-800/60 text-white p-5 sm:p-6 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#153D32] text-[#45EBBE] flex items-center justify-center border border-emerald-700/60 shrink-0">
                  {renderServiceIcon(selectedService.iconType, 'w-6 h-6')}
                </div>
                <div>
                  <div className="inline-block px-2.5 py-0.5 rounded-full bg-[#153D32] border border-emerald-700/60 text-[10px] font-bold text-[#45EBBE] uppercase tracking-wider mb-1">
                    সেবা নং {selectedService.number} · {selectedService.category}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black leading-tight text-white">
                    {selectedService.title}
                  </h3>
                  <p className="text-xs text-emerald-200/75">
                    {selectedService.subtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                className="p-1.5 rounded-xl bg-[#0E241E] text-emerald-200 hover:text-white hover:bg-[#153D32] transition-colors cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs sm:text-sm text-emerald-100/85">
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-[#45EBBE] uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#24CFA4]" />
                  <span>চিকিৎসার বিস্তারিত বিবরণ</span>
                </h4>
                <p className="text-emerald-50 leading-relaxed bg-[#0E241E] p-3.5 rounded-xl border border-emerald-800/50">
                  {selectedService.detailedDesc}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  কখন এই চিকিৎসা গ্রহণ করবেন?
                </h4>
                <ul className="space-y-1.5">
                  {selectedService.symptoms.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 bg-[#153D32]/50 p-2.5 rounded-xl border border-emerald-800/60">
                      <Check className="w-3.5 h-3.5 text-[#24CFA4] shrink-0 mt-0.5" />
                      <span className="text-emerald-50 text-xs">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  চিকিৎসার ধাপ বা প্রক্রিয়া
                </h4>
                <div className="space-y-1.5">
                  {selectedService.procedureSteps.map((step, idx) => (
                    <div key={idx} className="flex items-start gap-2.5 text-xs text-emerald-100">
                      <span className="w-5 h-5 rounded-full bg-[#153D32] border border-emerald-700/60 text-[#45EBBE] font-bold flex items-center justify-center shrink-0 text-[10px]">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  প্রধান সুবিধা ও উপকারিতা
                </h4>
                <div className="grid grid-cols-1 gap-1.5">
                  {selectedService.benefits.map((b, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-emerald-100">
                      <span className="text-[#45EBBE] font-bold">•</span>
                      <span>{b}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-1">
                  <span className="block text-[11px] font-bold text-emerald-200/60 uppercase">চিকিৎসার সময়কাল</span>
                  <span className="text-xs font-black text-white">{selectedService.duration}</span>
                </div>
                <div className="p-3 bg-[#0E241E] border border-emerald-800/50 rounded-xl space-y-1">
                  <span className="block text-[11px] font-bold text-emerald-200/60 uppercase">উপলব্ধ শাখা</span>
                  <span className="text-xs font-black text-[#45EBBE]">শাখা ১ ও শাখা ২ উভয়টিতে</span>
                </div>
              </div>

              <div className="p-3 bg-amber-950/40 border border-amber-700/60 rounded-xl text-xs text-amber-200 space-y-1">
                <strong className="block font-bold text-amber-100">পরামর্শ ও সতর্কতা:</strong>
                <p>{selectedService.careAdvice}</p>
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-[#0A1915] border-t border-emerald-800/60 flex flex-col sm:flex-row items-center gap-3">
              <button
                type="button"
                onClick={() => handleBookSpecificService(selectedService)}
                className="w-full sm:flex-1 py-2.5 px-4 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>এই সেবার জন্য সিরিয়াল নিন</span>
              </button>
              <a
                href="tel:01812358839"
                className="w-full sm:w-auto py-2.5 px-4 bg-[#153D32] hover:bg-[#1B4E40] border border-emerald-700/60 text-[#45EBBE] rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>সরাসরি কল: ০১৮১২-৩৫৮৮৩৯</span>
              </a>
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                className="w-full sm:w-auto py-2.5 px-4 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 text-emerald-100 rounded-xl font-bold text-xs transition-colors cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Flyer Lightbox Modal */}
      {showFlyerModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="relative bg-[#112620] rounded-2xl max-w-2xl w-full shadow-2xl border border-emerald-800/60 overflow-hidden my-6">
            <div className="bg-[#0A1915] text-white px-4 py-3 flex items-center justify-between border-b border-emerald-800/60">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#45EBBE]" />
                <h4 className="text-xs sm:text-sm font-bold">ইকবাল ডেন্টাল কেয়ার — অফিশিয়াল পোস্টার ও সেবাসমূহ</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowFlyerModal(false)}
                className="p-1.5 rounded-xl text-emerald-200 hover:text-white hover:bg-[#153D32] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-2 sm:p-4 bg-[#0B1F1A] max-h-[80vh] overflow-y-auto flex items-center justify-center">
              <img
                src="/assets/aistudio/IMG_20261026_205134_fce5fa9c.jpg"
                alt="ইকবাল ডেন্টাল কেয়ার ফুল ফ্লায়ার"
                className="max-h-[75vh] w-auto object-contain rounded-lg shadow-lg"
              />
            </div>
            <div className="p-3 bg-[#0A1915] border-t border-emerald-800/60 flex items-center justify-between gap-3 text-xs">
              <span className="text-emerald-200/75 font-medium">হটলাইন: <span className="font-mono text-[#45EBBE]">০১৮১২-৩৫৮৮৩৯</span></span>
              <button
                type="button"
                onClick={() => setShowFlyerModal(false)}
                className="px-4 py-1.5 bg-[#0E241E] hover:bg-[#153D32] border border-emerald-800/60 text-white rounded-xl font-bold text-xs cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Public Footer (Strictly Informational - Zero Admin / Dashboard Links) */}
      <footer className="bg-[#071511] text-emerald-200/70 text-xs py-8 border-t border-emerald-800/60 mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="space-y-1">
            <p className="font-bold text-white text-sm">
              ইকবাল হেলথকেয়ার নেটওয়ার্ক
            </p>
            <p className="text-emerald-200/65 text-xs">
              ইকবাল ফার্মেসী · ইকবাল ডেন্টাল কেয়ার-১ · ইকবাল ডেন্টাল কেয়ার-২
            </p>
          </div>
          <div className="space-y-1 text-center sm:text-right">
            <p className="text-emerald-100 font-semibold">
              জরুরি হটলাইন: <a href="tel:01812358839" className="text-[#45EBBE] font-mono font-bold hover:underline">০১৮১২-৩৫৮৮৩৯</a>
            </p>
            <p className="text-emerald-300/50 text-[11px]">
              © ২০২৬ ইকবাল হেলথকেয়ার। সকল অধিকার সংরক্ষিত।
            </p>
          </div>
        </div>
      </footer>

      {/* Invoice Verification & Patient History Modal */}
      <InvoiceVerificationModal
        isOpen={isVerifyModalOpen}
        onClose={() => setIsVerifyModalOpen(false)}
        initialQuery={verifyInitialQuery}
        transactions={transactions}
        onSendToPurchaseCart={onSendToPurchaseCart}
      />
    </div>
  );
};

async function compressPrescriptionPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ফাইল পড়তে ব্যর্থ হয়েছে'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ছবিটি সঠিক ফরম্যাটে নেই'));
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ছবি প্রসেস করা যায়নি'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 390000 && quality > 0.35) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const PublicHomeDeliveryCard: React.FC = () => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [requestedItemsText, setRequestedItemsText] = useState('');
  const [notes, setNotes] = useState('');
  const [prescriptionImageDataUrl, setPrescriptionImageDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdOrderNo, setCreatedOrderNo] = useState<string | null>(null);
  const [showRxCameraModal, setShowRxCameraModal] = useState(false);
  const [rxCameraFacing, setRxCameraFacing] = useState<'environment' | 'user'>('environment');
  const [rxCameraError, setRxCameraError] = useState<string | null>(null);
  const [showRxPreviewModal, setShowRxPreviewModal] = useState(false);
  const rxVideoRef = useRef<HTMLVideoElement | null>(null);
  const rxStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!showRxCameraModal) {
      if (rxStreamRef.current) {
        rxStreamRef.current.getTracks().forEach((t) => t.stop());
        rxStreamRef.current = null;
      }
      setRxCameraError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setRxCameraError(null);
      if (rxStreamRef.current) {
        rxStreamRef.current.getTracks().forEach((t) => t.stop());
        rxStreamRef.current = null;
      }
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setRxCameraError(
            'সরাসরি ব্রাউজার ক্যামেরা চালু করা যায়নি। নিচের "ফোনের ক্যামেরা অ্যাপ" দিয়ে ছবি তুলুন অথবা গ্যালারি থেকে আপলোড করুন।'
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: rxCameraFacing, width: { ideal: 1600 }, height: { ideal: 1200 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        rxStreamRef.current = stream;
        if (rxVideoRef.current) {
          rxVideoRef.current.srcObject = stream;
          await rxVideoRef.current.play().catch((err) => {
            console.warn('Public Rx camera preview warning:', err);
          });
        }
      } catch (err) {
        console.warn('Public Rx camera init error:', err);
        setRxCameraError(
          'ক্যামেরা চালু করা যায়নি। নিচের "ফোনের ক্যামেরা অ্যাপ" বাটনে চাপ দিন অথবা গ্যালারি থেকে আপলোড করুন।'
        );
      }
    })();
    return () => {
      cancelled = true;
      if (rxStreamRef.current) {
        rxStreamRef.current.getTracks().forEach((t) => t.stop());
        rxStreamRef.current = null;
      }
    };
  }, [showRxCameraModal, rxCameraFacing]);

  const handleCapturePublicRxPhoto = () => {
    const video = rxVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setRxCameraError('ক্যামেরা ফ্রেম এখনো প্রস্তুত নয় — অনুগ্রহ করে ১ সেকেন্ড অপেক্ষা করুন।');
      return;
    }
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setRxCameraError('ছবি প্রসেস করা যায়নি।');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    let quality = 0.8;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 390000 && quality > 0.35) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    setPrescriptionImageDataUrl(dataUrl);
    setErrorMsg(null);
    setShowRxCameraModal(false);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressPrescriptionPhoto(file);
      setPrescriptionImageDataUrl(compressed);
      setShowRxCameraModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim()) {
      setErrorMsg('অনুগ্রহ করে নাম, মোবাইল নম্বর এবং ডেলিভারির ঠিকানা লিখুন।');
      return;
    }
    if (!requestedItemsText.trim() && !prescriptionImageDataUrl) {
      setErrorMsg('অনুগ্রহ করে ওষুধের নাম লিখুন অথবা প্রেসক্রিপশনের ছবি আপলোড করুন।');
      return;
    }

    setSubmitting(true);
    try {
      const order = await submitPublicDeliveryOrder({
        shopId: 'shop_iqbal_pharmacy',
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: deliveryAddress.trim(),
        requestedItemsText: requestedItemsText.trim() || 'প্রেসক্রিপশন ছবি অনুযায়ী ওষুধ',
        notes: notes.trim() || undefined,
        prescriptionImageDataUrl: prescriptionImageDataUrl || undefined,
      });
      setCreatedOrderNo(order.orderNo);
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
      setRequestedItemsText('');
      setNotes('');
      setPrescriptionImageDataUrl('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'অর্ডার পাঠাতে সমস্যা হয়েছে, অনুগ্রহ করে সরাসরি কল করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#112620] text-white rounded-2xl p-6 sm:p-10 shadow-lg border border-emerald-800/60">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#153D32] text-[#45EBBE] text-xs font-semibold border border-emerald-700/60">
            <Truck className="w-3.5 h-3.5" />
            <span>হোম ডেলিভারি ও অনলাইন প্রেসক্রিপশন অর্ডার</span>
          </span>
          <h3 className="text-xl sm:text-3xl font-black text-white">
            ঘরে বসে আসল ওষুধ ডেলিভারি নিন
          </h3>
          <p className="text-xs sm:text-sm text-emerald-200/75">
            প্রেসক্রিপশনের ছবি অথবা ওষুধের তালিকা পাঠান—আমাদের ফার্মাসিস্ট দ্রুত যাচাই করে আপনার ঠিকানায় পৌঁছে দেবে।
          </p>
        </div>

        {createdOrderNo && (
          <div className="p-4 bg-[#153D32] border border-[#24CFA4]/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-emerald-100">
              <CheckCircle2 className="w-5 h-5 text-[#24CFA4] shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold text-[#45EBBE] text-sm">
                  অর্ডার সফলভাবে গ্রহণ করা হয়েছে!
                </p>
                <p className="mt-0.5">
                  আপনার অর্ডার নম্বর: <span className="font-mono font-black text-white">{createdOrderNo}</span> (স্ট্যাটাস: যাচাইয়ের অপেক্ষায়)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreatedOrderNo(null)}
              className="px-3 py-1.5 bg-[#0A1915] border border-emerald-700/60 rounded-lg text-xs font-bold text-[#45EBBE] hover:bg-[#0E241E] cursor-pointer shrink-0"
            >
              নতুন অর্ডার করুন
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 bg-rose-950/50 border border-rose-700/60 rounded-xl text-xs text-rose-200 font-semibold">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-emerald-100 mb-1">
                গ্রাহকের নাম *
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="আপনার পূর্ণ নাম লিখুন"
                className="w-full px-3.5 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-sm text-white placeholder-emerald-200/40 focus:outline-none focus:border-[#24CFA4]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-emerald-100 mb-1">
                মোবাইল নম্বর *
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01XXX-XXXXXX"
                className="w-full px-3.5 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-sm text-white placeholder-emerald-200/40 focus:outline-none focus:border-[#24CFA4] font-mono"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-emerald-100 mb-1">
              বিস্তারিত ডেলিভারি ঠিকানা *
            </label>
            <input
              type="text"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="গ্রাম/মহল্লা, ওয়ার্ড/বাড়ি নং, নিকটস্থ পরিচিত স্থান"
              className="w-full px-3.5 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-sm text-white placeholder-emerald-200/40 focus:outline-none focus:border-[#24CFA4]"
              required
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-emerald-100 mb-1">
                প্রয়োজনীয় ওষুধের তালিকা
              </label>
              <textarea
                rows={4}
                value={requestedItemsText}
                onChange={(e) => setRequestedItemsText(e.target.value)}
                placeholder="যেমন: Napa Extra 1 পাতা, Seclo 20mg 1 পাতা, Orsaline-N 5 টি..."
                className="w-full px-3.5 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-sm text-white placeholder-emerald-200/40 focus:outline-none focus:border-[#24CFA4]"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-emerald-100 mb-1.5">
                  প্রেসক্রিপশনের ছবি (সরাসরি তুলুন বা আপলোড করুন · ঐচ্ছিক)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRxCameraModal(true)}
                    className="flex items-center justify-center gap-1.5 px-3 py-3 bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] rounded-xl text-xs font-extrabold cursor-pointer transition-colors"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>{prescriptionImageDataUrl ? 'আবার ছবি তুলুন' : 'সরাসরি ছবি তুলুন'}</span>
                  </button>
                  <label className="flex items-center justify-center gap-1.5 px-3 py-3 bg-[#0A1915] hover:bg-[#0E241E] border border-dashed border-emerald-700/70 rounded-xl text-xs font-bold text-[#45EBBE] cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>{prescriptionImageDataUrl ? 'নতুন আপলোড' : 'ছবি আপলোড করুন'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                </div>
                {prescriptionImageDataUrl && (
                  <div className="mt-2 flex items-center gap-2 bg-[#0A1915] p-2 rounded-xl border border-emerald-800/60">
                    <button
                      type="button"
                      onClick={() => setShowRxPreviewModal(true)}
                      className="rounded-lg overflow-hidden border border-emerald-800/50 cursor-pointer shrink-0"
                    >
                      <img
                        src={prescriptionImageDataUrl}
                        alt="প্রেসক্রিপশন প্রিভিউ"
                        className="w-12 h-12 object-cover"
                      />
                    </button>
                    <span className="text-[11px] text-emerald-200 flex-1">প্রেসক্রিপশন সংযুক্ত হয়েছে</span>
                    <button
                      type="button"
                      onClick={() => setShowRxPreviewModal(true)}
                      className="px-2 py-1 text-[11px] font-bold text-[#45EBBE] bg-[#153D32] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>দেখুন</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrescriptionImageDataUrl('')}
                      className="p-1 text-rose-300 hover:text-rose-200 cursor-pointer"
                      aria-label="Remove prescription image"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-100 mb-1">
                  অতিরিক্ত নির্দেশনা (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="যেমন: সন্ধ্যার পর ডেলিভারি দেবেন"
                  className="w-full px-3.5 py-2 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-sm text-white placeholder-emerald-200/40 focus:outline-none focus:border-[#24CFA4]"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-5 bg-[#24CFA4] hover:bg-[#1EC097] disabled:opacity-60 text-[#042A21] rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
          >
            <Package className="w-4 h-4" />
            <span>{submitting ? 'অর্ডার পাঠানো হচ্ছে...' : 'হোম ডেলিভারি অর্ডার কনফার্ম করুন'}</span>
          </button>
        </form>
      </div>

      {showRxCameraModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4">
          <div className="bg-[#112620] text-emerald-50 rounded-2xl shadow-2xl max-w-lg w-full p-4 sm:p-5 space-y-3.5 border border-emerald-800/60">
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#45EBBE]" />
                <span>প্রেসক্রিপশনের সরাসরি ছবি তুলুন</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowRxCameraModal(false)}
                className="text-emerald-300/70 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {rxCameraError ? (
              <div className="p-3 bg-rose-950/60 border border-rose-700/60 rounded-xl text-xs text-rose-100">
                {rxCameraError}
              </div>
            ) : (
              <div className="relative rounded-xl overflow-hidden bg-black border border-emerald-800/60">
                <video ref={rxVideoRef} className="w-full h-64 object-cover" playsInline muted />
                <div className="absolute inset-3 border-2 border-dashed border-[#24CFA4]/60 rounded-lg pointer-events-none" />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!rxCameraError && (
                <button
                  type="button"
                  onClick={() =>
                    setRxCameraFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  className="px-3 py-2 text-xs font-bold text-emerald-100 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>ক্যামেরা ঘোরান</span>
                </button>
              )}
              <label className="px-3 py-2 text-xs font-bold text-[#45EBBE] bg-[#0A1915] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>ফোনের ক্যামেরা অ্যাপ</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>
              <label className="px-3 py-2 text-xs font-bold text-emerald-100 bg-[#0A1915] hover:bg-[#153D32] border border-emerald-700/60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>ফাইল আপলোড</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>
              {!rxCameraError && (
                <button
                  type="button"
                  onClick={handleCapturePublicRxPhoto}
                  className="ml-auto px-4 py-2 text-xs font-extrabold text-[#042A21] bg-[#24CFA4] hover:bg-[#1EC097] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>ছবি তুলুন</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showRxPreviewModal && prescriptionImageDataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4"
          onClick={() => setShowRxPreviewModal(false)}
        >
          <div
            className="bg-[#112620] border border-emerald-800/60 rounded-2xl max-w-2xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-emerald-800/50 pb-2">
              <h3 className="text-sm font-bold text-white">সংযুক্ত প্রেসক্রিপশন ছবি</h3>
              <button
                type="button"
                onClick={() => setShowRxPreviewModal(false)}
                className="p-1 text-emerald-300/70 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black rounded-xl overflow-hidden flex items-center justify-center max-h-[75vh]">
              <img
                src={prescriptionImageDataUrl}
                alt="প্রেসক্রিপশন"
                className="max-w-full max-h-[75vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const PublicLiveQueueAndBookingCard: React.FC<{ shopProfile?: ShopProfile }> = ({ shopProfile }) => {
  const rxSettings = shopProfile?.rxPadSettings || DEFAULT_RX_PAD_SETTINGS;
  const telehealthFee = rxSettings.telehealthFeeBdt ?? 300;
  const paymentNumber = rxSettings.telehealthPaymentNumber || shopProfile?.phone || '01812-358839';

  const [summaries, setSummaries] = useState<PublicQueueChamberSummary[]>(() =>
    (['dental_care_1', 'dental_care_2', 'iqbal_pharmacy'] as InvoiceSealType[]).map((ch) => ({
      chamber: ch,
      label: CHAMBER_META[ch].label,
      address: CHAMBER_META[ch].address,
      runningSerial: 0,
      lastSerial: 0,
      waitingCount: 0,
      completedCount: 0,
      telehealthCount: 0,
      dateStr: new Date().toISOString().slice(0, 10),
    }))
  );
  const [refreshing, setRefreshing] = useState(false);

  const [visitType, setVisitType] = useState<'chamber' | 'telehealth'>('chamber');
  const [chamber, setChamber] = useState<InvoiceSealType>('dental_care_1');
  const [dateStr, setDateStr] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState('বিকাল ৪:০০ - ৬:০০');
  const [telehealthMethod, setTelehealthMethod] = useState<'whatsapp' | 'google_meet' | 'zoom'>('whatsapp');
  const [paymentMethod, setPaymentMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [paymentTxId, setPaymentTxId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [complaint, setComplaint] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedAppt, setConfirmedAppt] = useState<ClinicalAppointment | null>(null);
  const [tokenQr, setTokenQr] = useState('');

  const loadQueue = async () => {
    setRefreshing(true);
    try {
      const data = await fetchPublicQueueSummary(new Date().toISOString().slice(0, 10));
      if (data.length > 0) setSummaries(data);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadQueue();
    const timer = setInterval(loadQueue, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!confirmedAppt) {
      setTokenQr('');
      return;
    }
    const text = `SERIAL #${confirmedAppt.serialNo} | ${CHAMBER_META[confirmedAppt.chamber].label} | ${confirmedAppt.dateStr} | ${confirmedAppt.patientName}`;
    QRCode.toDataURL(text, { width: 150, margin: 1 })
      .then(setTokenQr)
      .catch(() => setTokenQr(''));
  }, [confirmedAppt]);

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!patientName.trim() || !patientPhone.trim()) {
      setErrorMsg('রোগীর নাম ও মোবাইল নম্বর আবশ্যক।');
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitPublicAppointment({
        shopId: shopProfile?.shopId || 'shop_iqbal_pharmacy',
        chamber,
        dateStr,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        patientAge: patientAge.trim() || undefined,
        complaint: complaint.trim() || undefined,
        visitType,
        telehealthMethod: visitType === 'telehealth' ? telehealthMethod : undefined,
        timeSlot,
        paymentMethod: visitType === 'telehealth' ? paymentMethod : 'cash',
        paymentTxId: visitType === 'telehealth' ? paymentTxId.trim() || undefined : undefined,
        feeBdt: visitType === 'telehealth' ? telehealthFee : undefined,
      });
      setConfirmedAppt(created);
      setPatientName('');
      setPatientPhone('');
      setPatientAge('');
      setComplaint('');
      setPaymentTxId('');
      loadQueue();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'সিরিয়াল বুকিং করা যায়নি');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#112620] border border-emerald-800/60 rounded-2xl p-6 sm:p-8 shadow-lg space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#153D32] text-[#45EBBE] text-xs font-bold border border-emerald-700/60">
            <Calendar className="w-3.5 h-3.5" />
            <span>লাইভ সিরিয়াল কিউ ও অনলাইন বুকিং</span>
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-white mt-2">
            এখন কত নম্বর সিরিয়াল চলছে দেখুন ও অনলাইনে বুক করুন
          </h3>
        </div>
        <button
          type="button"
          onClick={loadQueue}
          disabled={refreshing}
          className="px-3 py-2 rounded-xl bg-[#0A1915] hover:bg-[#153D32] border border-emerald-700/60 text-xs font-bold text-[#45EBBE] inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>রিফ্রেশ করুন</span>
        </button>
      </div>

      {/* Live Queue Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {summaries.map((s) => (
          <div
            key={s.chamber}
            className="bg-[#0A1915] border border-emerald-800/60 rounded-2xl p-4 flex items-center justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-bold text-white truncate">{s.label}</div>
              <div className="text-[11px] text-emerald-200/65 truncate">{s.address}</div>
              <div className="text-[11px] font-mono text-emerald-300/80 pt-1">
                অপেক্ষমান: {s.waitingCount} · মোট: {s.lastSerial}
              </div>
            </div>
            <div className="text-right shrink-0 pl-3 border-l border-emerald-800/50">
              <div className="text-[10px] font-semibold text-emerald-300/70">চলমান সিরিয়াল</div>
              <div className="text-3xl font-black font-mono tabular-nums text-[#24CFA4] leading-tight">
                #{s.runningSerial}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Confirmation Card */}
      {confirmedAppt && (
        <div className="bg-[#0E241E] border border-[#24CFA4]/70 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <div className="text-xs font-bold text-[#45EBBE] flex items-center justify-center sm:justify-start gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>আপনার অনলাইন সিরিয়াল নিশ্চিত হয়েছে!</span>
            </div>
            <div className="text-lg font-black text-white">
              সিরিয়াল নং: <span className="font-mono text-[#24CFA4]">#{confirmedAppt.serialNo}</span> · {confirmedAppt.patientName}
            </div>
            <div className="text-xs text-emerald-100/80">
              {CHAMBER_META[confirmedAppt.chamber].label} · তারিখ: {confirmedAppt.dateStr}
              {confirmedAppt.timeSlot ? ` · ${confirmedAppt.timeSlot}` : ''}
              {confirmedAppt.visitType === 'telehealth' ? ' · টেলিহেলথ (ভিডিও কনসালটেশন)' : ''}
            </div>
            {confirmedAppt.paymentTxId && (
              <div className="text-[11px] font-mono text-amber-300">
                TxID: {confirmedAppt.paymentTxId} (ভেরিফিকেশনের অপেক্ষায়)
              </div>
            )}
          </div>
          {tokenQr && (
            <img
              src={tokenQr}
              alt="Serial Token QR"
              className="w-24 h-24 rounded-xl bg-white p-1.5 shrink-0"
            />
          )}
        </div>
      )}

      {/* Booking Form */}
      <form onSubmit={handleBookSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 max-w-md">
          <button
            type="button"
            onClick={() => setVisitType('chamber')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              visitType === 'chamber'
                ? 'bg-[#24CFA4] text-[#042A21] border-[#24CFA4]'
                : 'bg-[#0A1915] text-emerald-100 border-emerald-800/60'
            }`}
          >
            <Stethoscope className="w-4 h-4" />
            <span>চেম্বার সিরিয়াল</span>
          </button>
          <button
            type="button"
            onClick={() => setVisitType('telehealth')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              visitType === 'telehealth'
                ? 'bg-sky-500 text-white border-sky-400'
                : 'bg-[#0A1915] text-emerald-100 border-emerald-800/60'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>টেলিহেলথ (অনলাইন)</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200 font-semibold">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-emerald-100 mb-1">চেম্বার নির্বাচন *</label>
            <select
              value={chamber}
              onChange={(e) => setChamber(e.target.value as InvoiceSealType)}
              className="w-full px-3 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
            >
              <option value="dental_care_1">ইকবাল ডেন্টাল কেয়ার-১ (নতুনহাট)</option>
              <option value="dental_care_2">ইকবাল ডেন্টাল কেয়ার-২ (ওদারহাট)</option>
              <option value="iqbal_pharmacy">ইকবাল ফার্মেসী কনসালটেশন</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-emerald-100 mb-1">তারিখ *</label>
            <input
              type="date"
              required
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-emerald-100 mb-1">পছন্দের সময়</label>
            <select
              value={timeSlot}
              onChange={(e) => setTimeSlot(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
            >
              <option value="সকাল ৯:০০ - ১১:০০">সকাল ৯:০০ - ১১:০০</option>
              <option value="সকাল ১১:০০ - ১:০০">সকাল ১১:০০ - ১:০০</option>
              <option value="বিকাল ৪:০০ - ৬:০০">বিকাল ৪:০০ - ৬:০০</option>
              <option value="সন্ধ্যা ৬:০০ - ৯:০০">সন্ধ্যা ৬:০০ - ৯:০০</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-emerald-100 mb-1">রোগীর নাম *</label>
            <input
              type="text"
              required
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="আপনার পূর্ণ নাম"
              className="w-full px-3 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-emerald-100 mb-1">মোবাইল নম্বর *</label>
            <input
              type="tel"
              required
              value={patientPhone}
              onChange={(e) => setPatientPhone(e.target.value)}
              placeholder="01XXX-XXXXXX"
              className="w-full px-3 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white font-mono focus:border-[#24CFA4] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-emerald-100 mb-1">বয়স</label>
            <input
              type="text"
              value={patientAge}
              onChange={(e) => setPatientAge(e.target.value)}
              placeholder="যেমন: ৩০ বছর"
              className="w-full px-3 py-2.5 bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-emerald-100 mb-1">সমস্যার বিবরণ (ঐচ্ছিক)</label>
          <input
            type="text"
            value={complaint}
            onChange={(e) => setComplaint(e.target.value)}
            placeholder="যেমন: দাঁতে ব্যথা, স্কেলিং, জ্বর বা ফলো-আপ পরামর্শ"
            className="w-full px-3 py-2.5 text-xs bg-[#0A1915] border border-emerald-800/60 rounded-xl text-white focus:border-[#24CFA4] focus:outline-none"
          />
        </div>

        {visitType === 'telehealth' && (
          <div className="p-4 rounded-2xl bg-[#0A1915] border border-sky-700/50 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sky-200 flex items-center gap-1.5">
                <Video className="w-4 h-4" />
                অনলাইন ভিডিও কনসালটেশন পেমেন্ট (ফি: ৳{telehealthFee})
              </span>
              <span className="font-mono text-[#45EBBE]">
                bKash / Nagad: {paymentNumber}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={telehealthMethod}
                onChange={(e) => setTelehealthMethod(e.target.value as 'whatsapp' | 'google_meet' | 'zoom')}
                className="px-3 py-2 bg-[#112620] border border-emerald-800/60 rounded-xl text-white focus:border-sky-400 focus:outline-none"
              >
                <option value="whatsapp">WhatsApp ভিডিও কল</option>
                <option value="google_meet">Google Meet</option>
                <option value="zoom">Zoom Meeting</option>
              </select>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'bkash' | 'nagad')}
                className="px-3 py-2 bg-[#112620] border border-emerald-800/60 rounded-xl text-white focus:border-sky-400 focus:outline-none"
              >
                <option value="bkash">bKash (Send Money)</option>
                <option value="nagad">Nagad (Send Money)</option>
              </select>
              <input
                type="text"
                value={paymentTxId}
                onChange={(e) => setPaymentTxId(e.target.value)}
                placeholder="Transaction ID (TxID)"
                className="px-3 py-2 bg-[#112620] border border-emerald-800/60 rounded-xl text-white font-mono focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] disabled:opacity-60 text-[#042A21] font-extrabold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Calendar className="w-4 h-4" />
          <span>
            {submitting
              ? 'বুকিং হচ্ছে...'
              : visitType === 'telehealth'
              ? 'টেলিহেলথ সিরিয়াল কনফার্ম করুন'
              : 'অনলাইন সিরিয়াল নিন'}
          </span>
        </button>
      </form>
    </div>
  );
};


