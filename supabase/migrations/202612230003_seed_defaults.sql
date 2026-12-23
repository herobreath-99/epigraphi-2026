-- Epigraphi DZ — Idempotent Default Configuration Seeds (Pre-Launch Path B)
-- Preserves exact code defaults inspected in .data/epigraphi-billing.sqlite and src/lib/phase7Store.ts.
-- Chargily Pay V2 remains strictly locked to TEST MODE.

insert into public.subscription_settings (
  id,
  trial_enabled,
  trial_translation_count,
  chargily_mode,
  chargily_live_enabled,
  live_payment_activation_approved,
  subscription_system_enabled,
  updated_by
) values (
  'global',
  true,
  1,
  'TEST',
  false,
  false,
  true,
  'system'
) on conflict (id) do nothing;

insert into public.ai_settings (
  id,
  enabled,
  default_model,
  max_response_mode,
  free_chat_enabled,
  tool_credit_cost,
  daily_free_limit_per_user,
  enable_local_rag,
  enable_edcs_rag,
  enable_community_rag,
  show_beta_banner
) values (
  'global',
  true,
  'gemini-4-hydrogen',
  'balanced',
  true,
  0,
  80,
  true,
  true,
  true,
  true
) on conflict (id) do nothing;

insert into public.subscription_plans (
  id, slug, name_ar, name_fr, name_en,
  description_ar, description_fr, description_en,
  monthly_price_dzd, annual_price_dzd, monthly_quota, annual_monthly_quota,
  features_ar_json, features_fr_json, features_en_json, advanced_policy_json,
  is_featured, badge_ar, badge_fr, badge_en,
  is_active, display_order, pricing_configured_by_admin
) values
(
  'plan_basic', 'basic',
  'الباحث الأساسي', 'Chercheur Basique', 'Basic Researcher',
  'مناسبة للباحثين والطلبة لبدء توثيق وترجمة النقوش الأثرية شهرياً.',
  'Adaptée aux chercheurs et étudiants pour débuter la documentation épigraphique mensuelle.',
  'Ideal for individual researchers and students starting regular epigraphic translations.',
  500, 5000, 5, 5,
  '["5 ترجمات وتحليلات علمية بالذكاء الاصطناعي شهرياً (دون ترحيل)","قراءة وفق اصطلاحات Leiden وترجمة ثلاثية اللغة (عربي/فرنسي/إنجليزي)","أرشفة كاملة في مكتبة النقوش وتصدير تقارير PDF أكاديمية","دخول للأطلس الأثري ومجتمع البحث العلمي"]'::jsonb,
  '["5 traductions et analyses épigraphiques IA / mois (sans report)","Transcription selon Leiden et traduction trilingue (AR/FR/EN)","Archivage complet en bibliothèque et export PDF académique","Accès à l''Atlas archéologique et à la communauté scientifique"]'::jsonb,
  '["5 AI epigraphic readings & translations / month (no rollover)","Leiden convention breakdown & trilingual scholarly translation","Full archive library storage & academic PDF export","Access to Archaeological Atlas & Scientific Community"]'::jsonb,
  '{"allowEdcsLinking":true,"prioritySupport":false,"rolloverAllowed":false,"autoRenew":false}'::jsonb,
  false, '', '', '', true, 1, false
),
(
  'plan_professional', 'professional',
  'الباحث المحترف', 'Chercheur Professionnel', 'Professional Researcher',
  'مصممة للباحثين النشطين والبعثات الميدانية مع 15 ترجمة شهرياً ومقارنة متقدمة.',
  'Conçue pour les chercheurs actifs et missions terrain avec 15 traductions mensuelles.',
  'Built for active field archaeologists needing 15 monthly translations and comparison labs.',
  1200, 12000, 15, 15,
  '["15 ترجمة وتحليلاً علمياً بالذكاء الاصطناعي شهرياً (تُجدد كل دورة شهرية دون ترحيل)","مقارنة القراءات وربط قاعدة EDCS الحي وإعادة التفسير العلمي","تحليل التواريخ والكيانات التاريخية والمعجم النقشي متعدد التوسعات","توثيق جوازات الهوية الرقمية وتدقيق الحالات الميدانية"]'::jsonb,
  '["15 traductions et analyses IA / mois (renouvellement mensuel strict)","Comparaison de lectures, liaison EDCS directe et réinterprétation","Analyse chronologique, entités historiques et lexique épigraphique","Passeports numériques d''inscriptions et suivi terrain"]'::jsonb,
  '["15 AI translations & analyses / month (strict monthly cycle)","Advanced reading comparison, live EDCS linking & reinterpretation","Chronological dating, historical entities & multi-expansion lexicon","Digital Inscription Passports & field explorer synchronization"]'::jsonb,
  '{"allowEdcsLinking":true,"allowComparativeLab":true,"prioritySupport":true,"rolloverAllowed":false,"autoRenew":false}'::jsonb,
  true, 'الأكثر اختياراً', 'Recommandé', 'Recommended', true, 2, false
),
(
  'plan_advanced', 'advanced',
  'الباحث المتقدم', 'Chercheur Avancé', 'Advanced Researcher',
  'أعلى حصة شهرية للمخابر الجامعية والمشاريع البحثية المكثفة (40 ترجمة شهرياً).',
  'Notre quota mensuel le plus élevé pour laboratoires et projets intensifs (40 traductions/mois).',
  'High-capacity monthly quota for university laboratories and intensive epigraphic surveys (40/month).',
  2500, 25000, 40, 40,
  '["40 ترجمة وتحليلاً علمياً بالذكاء الاصطناعي شهرياً (دون ترحيل)","أولوية معالجة التحليلات وإعادة تفسير القراءات المتعددة","دعم سير عمل المخابر الجامعية وتقارير التحقق الببليوغرافي الكاملة","اشتراك سنوي يوفّر 12 دورة شهرية مستقلة (40 ترجمة كل شهر)"]'::jsonb,
  '["40 traductions et analyses IA / mois (sans report)","Priorité de traitement analytique et réinterprétations multiples","Flux complet de laboratoire universitaire et vérification bibliographique","Abonnement annuel en 12 périodes mensuelles distinctes (40/mois)"]'::jsonb,
  '["40 AI translations & OCR analyses / month (no rollover)","Priority analytical processing & multi-reading reinterpretation","Full university lab workflow & bibliographic verification reports","Annual billing grants 12 distinct monthly quota periods (40/month)"]'::jsonb,
  '{"allowEdcsLinking":true,"allowComparativeLab":true,"prioritySupport":true,"rolloverAllowed":false,"autoRenew":false}'::jsonb,
  false, '', '', '', true, 3, false
)
on conflict (id) do nothing;

insert into public.credit_packages (
  id, slug, name_ar, name_fr, name_en,
  description_ar, description_fr, description_en,
  credits_amount, price_dzd, expires_after_days, is_active, display_order
) values
(
  'pack_small', 'small',
  'حزمة صغيرة (10 أرصدة)', 'Pack Petit (10 crédits)', 'Small Credits Pack (10)',
  '10 ترجمات إضافية بدون تاريخ انتهاء.', '10 traductions supplémentaires sans expiration.', '10 additional translations with no expiry.',
  10, 500, null, true, 1
),
(
  'pack_medium', 'medium',
  'حزمة متوسطة (35 رصيداً)', 'Pack Moyen (35 crédits)', 'Medium Credits Pack (35)',
  '35 ترجمة إضافية للباحثين النشطين.', '35 traductions supplémentaires pour chercheurs actifs.', '35 additional translations for active researchers.',
  35, 1500, null, true, 2
),
(
  'pack_large', 'large',
  'حزمة كبيرة (100 رصيد)', 'Pack Grand (100 crédits)', 'Large Credits Pack (100)',
  '100 ترجمة إضافية للمشاريع والمخابر.', '100 traductions supplémentaires pour projets et laboratoires.', '100 additional translations for projects and laboratories.',
  100, 3800, null, true, 3
),
(
  'pack_custom', 'custom',
  'حزمة مخصصة للمخابر (250)', 'Pack Laboratoire Sur-Mesure (250)', 'Custom Institutional Pack (250)',
  'حزمة قابلة للتعديل من لوحة الإدارة (افتراضياً 250 رصيد) للمخابر والفرق البحثية.',
  'Pack configurable par l''administration (250 crédits par défaut) pour laboratoires.',
  'Admin-configurable institutional pack (default 250 credits) for research laboratories.',
  250, 8500, null, true, 4
)
on conflict (id) do nothing;

-- After signing up and verifying your admin account via Supabase Auth, run ONCE in SQL Editor:
-- INSERT INTO public.user_roles (user_id, role)
-- SELECT id, 'admin' FROM auth.users WHERE email = 'haydert469@gmail.com'
-- ON CONFLICT (user_id, role) DO NOTHING;
