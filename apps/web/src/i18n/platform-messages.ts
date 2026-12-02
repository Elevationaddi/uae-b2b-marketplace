/** Phase 9B catalogue: emergency controls (kill switches). */
export const platformEn = {
  'admin.nav.platform': 'Emergency controls',
  'platform.title': 'Emergency controls',
  'platform.intro':
    'Pause a platform function during an incident. Every change needs a reason and your authenticator code, is recorded in the audit log, and takes effect everywhere within a few seconds. Paused functions are announced to users.',
  'platform.function': 'Function',
  'platform.last_change': 'Last change',
  'platform.paused': 'Paused',
  'platform.running': 'Running',
  'platform.never_changed': 'Never paused',
  'platform.pause': 'Pause',
  'platform.resume': 'Resume',
  'platform.pause_title': 'Pause {name}',
  'platform.resume_title': 'Resume {name}',
  'platform.paused_ok': '{name} is paused.',
  'platform.resumed_ok': '{name} is running again.',
  'platform.reason_hint': 'Required. Recorded in the audit log with your name.',
  'platform.notice_maintenance':
    'The platform is in maintenance. You can view information, but changes are paused for now.',
  'platform.notice_paused': 'Temporarily paused:',

  'platform.switch.MAINTENANCE': 'Maintenance mode',
  'platform.switch.REGISTRATION': 'Registration',
  'platform.switch.ONBOARDING': 'Company onboarding',
  'platform.switch.PRODUCT_SUBMISSIONS': 'Product submissions',
  'platform.switch.CHECKOUT': 'Checkout',
  'platform.switch.PAYMENT_INITIATION': 'Payments',
  'platform.switch.PAYOUT_SUBMISSION': 'Payout submission',
  'platform.switch.REFUND_SUBMISSION': 'Refund submission',
  'platform.switch.UPLOADS': 'File uploads',

  'platform.effect.MAINTENANCE':
    'Company users can still view information, sign in and out, reset passwords and end sessions; every other change is refused. Staff tools, payment provider notifications and scheduled tasks keep running.',
  'platform.effect.REGISTRATION':
    'New accounts cannot be created. Existing users sign in as usual and email verification links still work.',
  'platform.effect.ONBOARDING':
    'New companies cannot be created and verification cannot be submitted. Compliance can still review cases already submitted.',
  'platform.effect.PRODUCT_SUBMISSIONS':
    'Suppliers cannot submit products for review or publish storefronts. Drafts can still be edited and live listings stay live.',
  'platform.effect.CHECKOUT':
    'Buyers cannot start a checkout or accept a quote. Checkouts already started can still be paid unless payments are also paused; reserved stock is released when reservations expire as usual.',
  'platform.effect.PAYMENT_INITIATION':
    'Buyers cannot start a payment. Payments already started finish normally and payment provider notifications are always processed; unpaid checkouts expire as usual and release their stock.',
  'platform.effect.PAYOUT_SUBMISSION':
    'Approved payouts are not sent to the payment provider; they wait and are sent automatically after resuming. Payouts already with the provider are not affected. Requests and approvals continue.',
  'platform.effect.REFUND_SUBMISSION':
    'Approved refunds are not sent to the payment provider; they wait and are sent automatically after resuming. Refunds already with the provider are not affected. Requests and approvals continue.',
  'platform.effect.UPLOADS':
    'No files can be uploaded anywhere on the platform. Files already uploaded stay available.',

  'error.platform.paused.MAINTENANCE':
    'The platform is in maintenance and changes are paused. Please try again later.',
  'error.platform.paused.REGISTRATION':
    'New registrations are paused for now. Please try again later.',
  'error.platform.paused.ONBOARDING':
    'Company onboarding is paused for now. Your information is kept; please try again later.',
  'error.platform.paused.PRODUCT_SUBMISSIONS':
    'Product submissions are paused for now. Your draft is kept; please try again later.',
  'error.platform.paused.CHECKOUT':
    'Checkout is paused for now. Your cart is kept; please try again later.',
  'error.platform.paused.PAYMENT_INITIATION':
    'Payments are paused for now. Nothing was charged; please try again later.',
  'error.platform.paused.PAYOUT_SUBMISSION': 'Payout submission is paused.',
  'error.platform.paused.REFUND_SUBMISSION': 'Refund submission is paused.',
  'error.platform.paused.UPLOADS': 'File uploads are paused for now. Please try again later.',
  'error.platform.already_in_state':
    'This function is already in that state. Reload to see the latest change.',
  'admin.nav.settings': 'Operational settings',
  'settings.title': 'Operational settings',
  'settings.intro':
    'Limits you can adjust without a release, each within fixed bounds. Every change needs a reason and your authenticator code and is recorded in the audit log with the old and new value. Commission, dispute window, VAT and retention are not here: they are founder or legal decisions.',
  'settings.setting': 'Setting',
  'settings.value': 'Current value',
  'settings.default_range': 'Default {def}; allowed {min} to {max}',
  'settings.default_in_use': 'Default in use',
  'settings.change': 'Change',
  'settings.change_title': 'Change {name}',
  'settings.applies_to_new':
    'The new value applies to new work only. Tickets, reservations and payment deadlines that already exist keep their current timing.',
  'settings.new_value': 'New value',
  'settings.range': 'Between {min} and {max}.',
  'settings.unit.tickets': '{n} tickets',
  'settings.unit.days': '{n} days',
  'settings.unit.hours': '{n} hours',
  'settings.unit.minutes': '{n} minutes',
  'settings.key.SUPPORT_OPEN_TICKETS_DEFAULT': 'Open support tickets per company',
  'settings.key.SUPPORT_AUTO_CLOSE_DAYS': 'Auto-close resolved tickets after',
  'settings.key.QUOTE_PAYMENT_WINDOW_HOURS': 'Time to pay after accepting a quote',
  'settings.key.RESERVATION_MINUTES': 'Stock reservation at checkout',
  'settings.help.SUPPORT_OPEN_TICKETS_DEFAULT':
    'Default cap for companies without their own exception. Payment, security and compliance tickets are always accepted.',
  'settings.help.SUPPORT_AUTO_CLOSE_DAYS':
    'A resolved ticket with no reply from the customer closes after this many days.',
  'settings.help.QUOTE_PAYMENT_WINDOW_HOURS':
    'Fixed when the buyer accepts; changing it does not move deadlines already set.',
  'settings.help.RESERVATION_MINUTES':
    'How long stock is held while the buyer pays; separate from the quote payment time.',
  'error.settings.unchanged': 'That is already the current value.',
};

export const platformAr: Record<keyof typeof platformEn, string> = {
  'admin.nav.platform': 'ضوابط الطوارئ',
  'platform.title': 'ضوابط الطوارئ',
  'platform.intro':
    'أوقف إحدى وظائف المنصة مؤقتاً أثناء حادث. يتطلب كل تغيير سبباً ورمز المصادقة الخاص بك، ويُسجَّل في سجل التدقيق، ويسري في كل مكان خلال ثوانٍ. يتم إعلام المستخدمين بالوظائف الموقوفة.',
  'platform.function': 'الوظيفة',
  'platform.last_change': 'آخر تغيير',
  'platform.paused': 'موقوفة',
  'platform.running': 'تعمل',
  'platform.never_changed': 'لم تُوقف قط',
  'platform.pause': 'إيقاف مؤقت',
  'platform.resume': 'استئناف',
  'platform.pause_title': 'إيقاف {name} مؤقتاً',
  'platform.resume_title': 'استئناف {name}',
  'platform.paused_ok': 'تم إيقاف {name} مؤقتاً.',
  'platform.resumed_ok': 'عادت {name} إلى العمل.',
  'platform.reason_hint': 'مطلوب. يُسجَّل في سجل التدقيق مع اسمك.',
  'platform.notice_maintenance':
    'المنصة في وضع الصيانة. يمكنك عرض المعلومات، لكن التغييرات متوقفة مؤقتاً.',
  'platform.notice_paused': 'متوقف مؤقتاً:',

  'platform.switch.MAINTENANCE': 'وضع الصيانة',
  'platform.switch.REGISTRATION': 'التسجيل',
  'platform.switch.ONBOARDING': 'تسجيل الشركات',
  'platform.switch.PRODUCT_SUBMISSIONS': 'تقديم المنتجات',
  'platform.switch.CHECKOUT': 'إتمام الشراء',
  'platform.switch.PAYMENT_INITIATION': 'المدفوعات',
  'platform.switch.PAYOUT_SUBMISSION': 'إرسال الدفعات للموردين',
  'platform.switch.REFUND_SUBMISSION': 'إرسال المبالغ المستردة',
  'platform.switch.UPLOADS': 'رفع الملفات',

  'platform.effect.MAINTENANCE':
    'يمكن لمستخدمي الشركات عرض المعلومات وتسجيل الدخول والخروج وإعادة تعيين كلمات المرور وإنهاء الجلسات؛ ويُرفض أي تغيير آخر. تستمر أدوات الموظفين وإشعارات مزوّد الدفع والمهام المجدولة في العمل.',
  'platform.effect.REGISTRATION':
    'لا يمكن إنشاء حسابات جديدة. يسجّل المستخدمون الحاليون الدخول كالمعتاد وتبقى روابط التحقق من البريد صالحة.',
  'platform.effect.ONBOARDING':
    'لا يمكن إنشاء شركات جديدة ولا تقديم طلبات التحقق. يستطيع فريق الامتثال مراجعة الحالات المقدمة مسبقاً.',
  'platform.effect.PRODUCT_SUBMISSIONS':
    'لا يمكن للموردين تقديم المنتجات للمراجعة أو نشر المتاجر. يمكن تعديل المسودات وتبقى القوائم المنشورة كما هي.',
  'platform.effect.CHECKOUT':
    'لا يمكن للمشترين بدء عملية شراء أو قبول عرض سعر. يمكن دفع عمليات الشراء التي بدأت إلا إذا أُوقفت المدفوعات أيضاً؛ ويُحرَّر المخزون المحجوز عند انتهاء الحجز كالمعتاد.',
  'platform.effect.PAYMENT_INITIATION':
    'لا يمكن للمشترين بدء الدفع. تكتمل المدفوعات التي بدأت بشكل طبيعي وتُعالج إشعارات مزوّد الدفع دائماً؛ وتنتهي عمليات الشراء غير المدفوعة كالمعتاد ويُحرَّر مخزونها.',
  'platform.effect.PAYOUT_SUBMISSION':
    'لا تُرسل الدفعات المعتمدة إلى مزوّد الدفع؛ بل تنتظر وتُرسل تلقائياً بعد الاستئناف. لا تتأثر الدفعات الموجودة لدى المزوّد. تستمر الطلبات والموافقات.',
  'platform.effect.REFUND_SUBMISSION':
    'لا تُرسل المبالغ المستردة المعتمدة إلى مزوّد الدفع؛ بل تنتظر وتُرسل تلقائياً بعد الاستئناف. لا تتأثر المبالغ الموجودة لدى المزوّد. تستمر الطلبات والموافقات.',
  'platform.effect.UPLOADS': 'لا يمكن رفع أي ملفات على المنصة. تبقى الملفات المرفوعة متاحة.',

  'error.platform.paused.MAINTENANCE':
    'المنصة في وضع الصيانة والتغييرات متوقفة. يُرجى المحاولة لاحقاً.',
  'error.platform.paused.REGISTRATION': 'التسجيل الجديد متوقف مؤقتاً. يُرجى المحاولة لاحقاً.',
  'error.platform.paused.ONBOARDING':
    'تسجيل الشركات متوقف مؤقتاً. تم حفظ معلوماتك؛ يُرجى المحاولة لاحقاً.',
  'error.platform.paused.PRODUCT_SUBMISSIONS':
    'تقديم المنتجات متوقف مؤقتاً. تم حفظ المسودة؛ يُرجى المحاولة لاحقاً.',
  'error.platform.paused.CHECKOUT':
    'إتمام الشراء متوقف مؤقتاً. تم حفظ سلتك؛ يُرجى المحاولة لاحقاً.',
  'error.platform.paused.PAYMENT_INITIATION':
    'المدفوعات متوقفة مؤقتاً. لم يتم خصم أي مبلغ؛ يُرجى المحاولة لاحقاً.',
  'error.platform.paused.PAYOUT_SUBMISSION': 'إرسال الدفعات متوقف مؤقتاً.',
  'error.platform.paused.REFUND_SUBMISSION': 'إرسال المبالغ المستردة متوقف مؤقتاً.',
  'error.platform.paused.UPLOADS': 'رفع الملفات متوقف مؤقتاً. يُرجى المحاولة لاحقاً.',
  'error.platform.already_in_state':
    'هذه الوظيفة في هذه الحالة بالفعل. أعد التحميل لرؤية آخر تغيير.',
  'admin.nav.settings': 'الإعدادات التشغيلية',
  'settings.title': 'الإعدادات التشغيلية',
  'settings.intro':
    'حدود يمكنك تعديلها دون إصدار جديد، كلٌّ ضمن نطاق ثابت. يتطلب كل تغيير سبباً ورمز المصادقة الخاص بك ويُسجَّل في سجل التدقيق مع القيمة القديمة والجديدة. العمولة وفترة النزاع وضريبة القيمة المضافة والاحتفاظ بالبيانات ليست هنا لأنها قرارات المؤسِّسة أو قرارات قانونية.',
  'settings.setting': 'الإعداد',
  'settings.value': 'القيمة الحالية',
  'settings.default_range': 'الافتراضي {def}؛ المسموح من {min} إلى {max}',
  'settings.default_in_use': 'القيمة الافتراضية مستخدمة',
  'settings.change': 'تغيير',
  'settings.change_title': 'تغيير {name}',
  'settings.applies_to_new':
    'تنطبق القيمة الجديدة على العمل الجديد فقط. تحتفظ التذاكر والحجوزات ومواعيد الدفع الحالية بتوقيتها.',
  'settings.new_value': 'القيمة الجديدة',
  'settings.range': 'بين {min} و{max}.',
  'settings.unit.tickets': '{n} تذاكر',
  'settings.unit.days': '{n} أيام',
  'settings.unit.hours': '{n} ساعات',
  'settings.unit.minutes': '{n} دقائق',
  'settings.key.SUPPORT_OPEN_TICKETS_DEFAULT': 'تذاكر الدعم المفتوحة لكل شركة',
  'settings.key.SUPPORT_AUTO_CLOSE_DAYS': 'الإغلاق التلقائي للتذاكر المحلولة بعد',
  'settings.key.QUOTE_PAYMENT_WINDOW_HOURS': 'مهلة الدفع بعد قبول عرض السعر',
  'settings.key.RESERVATION_MINUTES': 'حجز المخزون عند إتمام الشراء',
  'settings.help.SUPPORT_OPEN_TICKETS_DEFAULT':
    'الحد الافتراضي للشركات التي ليس لها استثناء خاص. تُقبل تذاكر الدفع والأمان والامتثال دائماً.',
  'settings.help.SUPPORT_AUTO_CLOSE_DAYS':
    'تُغلق التذكرة المحلولة دون رد من العميل بعد هذا العدد من الأيام.',
  'settings.help.QUOTE_PAYMENT_WINDOW_HOURS':
    'تُحدَّد عند قبول المشتري؛ ولا يؤدي تغييرها إلى نقل المواعيد المحددة مسبقاً.',
  'settings.help.RESERVATION_MINUTES':
    'مدة حجز المخزون أثناء الدفع؛ وهي منفصلة عن مهلة دفع عرض السعر.',
  'error.settings.unchanged': 'هذه هي القيمة الحالية بالفعل.',
};
