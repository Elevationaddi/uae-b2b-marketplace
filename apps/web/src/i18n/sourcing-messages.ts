/** Founder Phase 9 section 15: sourcing-only pilot mode. */
export const sourcingEn = {
  'sourcing.notice':
    'Sourcing pilot: find suppliers, request and compare quotations and message companies here. Orders and payments are not made through the platform during the pilot.',
  'sourcing.awarded':
    'You selected this quotation. During the sourcing pilot the platform does not create an order or take payment: agree the purchase order, delivery and payment directly with the supplier. You can message them from the quotation.',
  'sourcing.accept_note':
    'Sourcing pilot: selecting a quotation creates no order and no payment on the platform.',
  'error.checkout.sourcing_only':
    'During the sourcing pilot, orders are not placed on the platform. Request a quotation instead.',
  'pd.trading.sourcing_only':
    'Sourcing pilot: orders are not placed on the platform. You can request a quotation.',
} as const;

export const sourcingAr: Record<keyof typeof sourcingEn, string> = {
  'sourcing.notice':
    'مرحلة تجريبية للتوريد: ابحثوا عن الموردين واطلبوا عروض الأسعار وقارنوها وراسلوا الشركات هنا. لا تتم الطلبات والمدفوعات عبر المنصة خلال هذه المرحلة.',
  'sourcing.awarded':
    'اخترتم عرض السعر هذا. خلال المرحلة التجريبية لا تنشئ المنصة طلباً ولا تتلقى دفعات: اتفقوا على أمر الشراء والتوصيل والدفع مباشرة مع المورد. يمكنكم مراسلته من صفحة العرض.',
  'sourcing.accept_note':
    'مرحلة تجريبية للتوريد: اختيار عرض السعر لا ينشئ طلباً ولا دفعة على المنصة.',
  'error.checkout.sourcing_only':
    'خلال المرحلة التجريبية للتوريد لا تُقدَّم الطلبات عبر المنصة. اطلبوا عرض سعر بدلاً من ذلك.',
  'pd.trading.sourcing_only':
    'مرحلة تجريبية للتوريد: لا تُقدَّم الطلبات عبر المنصة. يمكنكم طلب عرض سعر.',
};
