import type { NotificationType } from '@app/contracts';
import { enqueueEmail, type Prisma, type Tx } from '@app/db';

type Payload = Record<string, string | number | null>;

const STAGE_EN: Record<string, string> = {
  PRODUCTION_SCHEDULED: 'production scheduled',
  PRODUCTION_STARTED: 'production started',
  PRODUCTION_COMPLETED: 'production completed',
  MATERIALS: 'materials being prepared',
  IN_PRODUCTION: 'in production',
  QUALITY_CHECK: 'quality check',
  PACKING: 'packing',
  READY_TO_SHIP: 'ready to ship',
  DELAYED: 'delayed',
};
const STAGE_AR: Record<string, string> = {
  PRODUCTION_SCHEDULED: 'تمت جدولة الإنتاج',
  PRODUCTION_STARTED: 'بدأ الإنتاج',
  PRODUCTION_COMPLETED: 'اكتمل الإنتاج',
  MATERIALS: 'تجهيز المواد',
  IN_PRODUCTION: 'قيد الإنتاج',
  QUALITY_CHECK: 'فحص الجودة',
  PACKING: 'التغليف',
  READY_TO_SHIP: 'جاهز للشحن',
  DELAYED: 'متأخر',
};

/** Which email opt-in governs a notification type (in-app is always on). */
function emailCategory(type: NotificationType): 'rfqs' | 'quotes' | 'messages' | 'support' {
  // Support replies answer a request the user made: always emailed, never marketing.
  if (type.startsWith('support.')) return 'support';
  if (
    type.startsWith('quote.') ||
    type.startsWith('order.') ||
    type.startsWith('dispute.') ||
    type.startsWith('payout.')
  )
    return 'quotes';
  if (type.startsWith('message.')) return 'messages';
  return 'rfqs';
}

const SUMMARY: Record<
  NotificationType,
  { en: (p: Payload) => string; ar: (p: Payload) => string }
> = {
  'rfq.invited': {
    en: (p) => `You are invited to quote on ${p.rfq_number}`,
    ar: (p) => `تمت دعوتك لتقديم عرض سعر على ${p.rfq_number}`,
  },
  'rfq.matched': {
    en: (p) => `New request for quotation in your category: ${p.rfq_number}`,
    ar: (p) => `طلب عرض سعر جديد في فئتك: ${p.rfq_number}`,
  },
  'rfq.question': {
    en: (p) => `New question on ${p.rfq_number}`,
    ar: (p) => `سؤال جديد على ${p.rfq_number}`,
  },
  'rfq.cancelled': {
    en: (p) => `${p.rfq_number} was cancelled by the buyer`,
    ar: (p) => `ألغى المشتري ${p.rfq_number}`,
  },
  'rfq.expired': {
    en: (p) => `${p.rfq_number} has closed`,
    ar: (p) => `تم إغلاق ${p.rfq_number}`,
  },
  'rfq.awarded_other': {
    en: (p) => `${p.rfq_number} was awarded to another supplier`,
    ar: (p) => `تمت ترسية ${p.rfq_number} على مورد آخر`,
  },
  'quote.sample_dispatched': {
    en: (p) => `The free sample for ${p.rfq_number} has been dispatched`,
    ar: (p) => `تم شحن العينة المجانية لطلب ${p.rfq_number}`,
  },
  'quote.sample_ready': {
    en: (p) => `The free sample for ${p.rfq_number} is ready for collection`,
    ar: (p) => `العينة المجانية لطلب ${p.rfq_number} جاهزة للاستلام`,
  },
  'quote.sample_received': {
    en: (p) => `The buyer confirmed receipt of the free sample for ${p.rfq_number}`,
    ar: (p) => `أكد المشتري استلام العينة المجانية لطلب ${p.rfq_number}`,
  },
  'quote.sample_cancelled': {
    en: (p) => `The supplier cancelled the free sample for ${p.rfq_number}`,
    ar: (p) => `ألغى المورد العينة المجانية لطلب ${p.rfq_number}`,
  },
  'quote.submitted': {
    en: (p) => `New quotation on ${p.rfq_number} from ${p.company}`,
    ar: (p) => `عرض سعر جديد على ${p.rfq_number} من ${p.company}`,
  },
  'quote.revised': {
    en: (p) => `Revised quotation on ${p.rfq_number} from ${p.company}`,
    ar: (p) => `عرض سعر معدل على ${p.rfq_number} من ${p.company}`,
  },
  'quote.withdrawn': {
    en: (p) => `${p.company} withdrew its quotation on ${p.rfq_number}`,
    ar: (p) => `سحب ${p.company} عرض السعر على ${p.rfq_number}`,
  },
  'quote.revision_requested': {
    en: (p) => `The buyer asked for a revised quotation on ${p.rfq_number}`,
    ar: (p) => `طلب المشتري عرض سعر معدلاً على ${p.rfq_number}`,
  },
  'quote.declined': {
    en: (p) => `Your quotation on ${p.rfq_number} was declined`,
    ar: (p) => `تم رفض عرض السعر الخاص بك على ${p.rfq_number}`,
  },
  'quote.accepted': {
    en: (p) => `Your quotation on ${p.rfq_number} was accepted`,
    ar: (p) => `تم قبول عرض السعر الخاص بك على ${p.rfq_number}`,
  },
  'quote.expired': {
    en: (p) => `A quotation on ${p.rfq_number} expired`,
    ar: (p) => `انتهت صلاحية عرض سعر على ${p.rfq_number}`,
  },
  'message.new': {
    en: (p) => `New message from ${p.company}`,
    ar: (p) => `رسالة جديدة من ${p.company}`,
  },
  'order.paid': {
    en: (p) =>
      `Payment confirmed for ${p.order_number}${p.po_reference ? ` (PO ${p.po_reference})` : ''}`,
    ar: (p) =>
      `تم تأكيد الدفع للطلب ${p.order_number}${p.po_reference ? ` (أمر الشراء ${p.po_reference})` : ''}`,
  },
  'order.received': {
    en: (p) =>
      `New paid order ${p.order_number}${p.po_reference ? ` (buyer PO ${p.po_reference})` : ''}`,
    ar: (p) =>
      `طلب مدفوع جديد ${p.order_number}${p.po_reference ? ` (أمر شراء المشتري ${p.po_reference})` : ''}`,
  },
  'order.cancelled': {
    en: (p) => `${p.order_number} was cancelled`,
    ar: (p) => `تم إلغاء الطلب ${p.order_number}`,
  },
  'order.payment_due': {
    en: (p) => `Payment is due for ${p.order_number}`,
    ar: (p) => `الدفع مستحق للطلب ${p.order_number}`,
  },
  'order.dispatched': {
    en: (p) => `${p.order_number} has been dispatched`,
    ar: (p) => `تم شحن الطلب ${p.order_number}`,
  },
  'order.delivered': {
    en: (p) => `The supplier reported ${p.order_number} as delivered`,
    ar: (p) => `أبلغ المورد بتسليم الطلب ${p.order_number}`,
  },
  'order.completed': {
    en: (p) => `The buyer confirmed receipt of ${p.order_number}`,
    ar: (p) => `أكد المشتري استلام الطلب ${p.order_number}`,
  },
  'order.supplier_cancelled': {
    en: (p) =>
      `The supplier asked to cancel ${p.order_number}; a full refund is awaiting finance approval`,
    ar: (p) => `طلب المورد إلغاء الطلب ${p.order_number}؛ والاسترداد الكامل بانتظار موافقة المالية`,
  },
  'order.buyer_cancel_requested': {
    en: (p) =>
      `The buyer asked to cancel ${p.order_number}; a full refund is awaiting finance approval`,
    ar: (p) =>
      `طلب المشتري إلغاء الطلب ${p.order_number}؛ والاسترداد الكامل بانتظار موافقة المالية`,
  },
  'order.buyer_cancel_review': {
    en: (p) => `The buyer asked to cancel ${p.order_number}; please accept or decline`,
    ar: (p) => `طلب المشتري إلغاء الطلب ${p.order_number}؛ يرجى القبول أو الرفض`,
  },
  'order.cancel_declined': {
    en: (p) => `The supplier declined your cancellation of ${p.order_number}`,
    ar: (p) => `رفض المورد طلب إلغاء الطلب ${p.order_number}`,
  },
  'order.cancel_refund_review': {
    en: (p) =>
      `The supplier accepted your cancellation of ${p.order_number}; the refund awaits finance approval`,
    ar: (p) => `قبل المورد إلغاء الطلب ${p.order_number}؛ والاسترداد بانتظار موافقة المالية`,
  },
  'order.auto_completed': {
    en: (p) => `${p.order_number} was completed automatically after the dispute window ended`,
    ar: (p) => `اكتمل الطلب ${p.order_number} تلقائيًا بعد انتهاء فترة النزاع`,
  },
  'order.refunded': {
    en: (p) => `A refund was confirmed for ${p.order_number}`,
    ar: (p) => `تم تأكيد استرداد مبلغ للطلب ${p.order_number}`,
  },
  'dispute.opened': {
    en: (p) => `A dispute was opened on ${p.order_number}`,
    ar: (p) => `تم فتح نزاع على الطلب ${p.order_number}`,
  },
  'dispute.updated': {
    en: (p) => `Dispute ${p.dispute_number} was updated`,
    ar: (p) => `تم تحديث النزاع ${p.dispute_number}`,
  },
  'payout.paid': {
    en: (p) => `Payout ${p.payout_number} was paid by the provider`,
    ar: (p) => `دفع مزود الدفع التحويل ${p.payout_number}`,
  },
  'payout.failed': {
    en: (p) => `Payout ${p.payout_number} failed at the provider`,
    ar: (p) => `فشل التحويل ${p.payout_number} لدى مزود الدفع`,
  },
  'order.chargeback_opened': {
    en: (p) => `A card chargeback was opened on ${p.order_number}; its payout is on hold`,
    ar: (p) => `تم فتح اعتراض على عملية البطاقة للطلب ${p.order_number}؛ والتحويل الخاص به معلق`,
  },
  'order.chargeback_won': {
    en: (p) => `The chargeback on ${p.order_number} was decided in your favour`,
    ar: (p) => `صدر قرار الاعتراض على الطلب ${p.order_number} لصالحكم`,
  },
  'order.chargeback_lost': {
    en: (p) => `The chargeback on ${p.order_number} was lost; see Finance for the amount`,
    ar: (p) => `خُسر الاعتراض على الطلب ${p.order_number}؛ راجعوا صفحة المالية لمعرفة المبلغ`,
  },
  'certificate.verified': {
    en: (p) => `Certificate verified: ${p.name}`,
    ar: (p) => `تم التحقق من الشهادة: ${p.name}`,
  },
  'certificate.rejected': {
    en: (p) => `Certificate not accepted: ${p.name}`,
    ar: (p) => `لم تُقبل الشهادة: ${p.name}`,
  },
  'certificate.expiring': {
    en: (p) => `Certificate ${p.name} expires on ${p.valid_until}: upload the renewed certificate`,
    ar: (p) => `تنتهي صلاحية الشهادة ${p.name} في ${p.valid_until}: ارفعوا الشهادة المجددة`,
  },
  'certificate.expired': {
    en: (p) => `Certificate ${p.name} has expired and no longer shows the verified badge`,
    ar: (p) => `انتهت صلاحية الشهادة ${p.name} ولم تعد تظهر بشارة التحقق`,
  },
  'order.progress': {
    en: (p) => `Production update on ${p.order_number}: ${STAGE_EN[String(p.stage)] ?? p.stage}`,
    ar: (p) => `تحديث الإنتاج للطلب ${p.order_number}: ${STAGE_AR[String(p.stage)] ?? p.stage}`,
  },
  'order.part_dispatched': {
    en: (p) => `Shipment ${p.position} of ${p.order_number} is on its way; more to follow`,
    ar: (p) => `الشحنة ${p.position} من الطلب ${p.order_number} في الطريق، وتتبعها شحنات أخرى`,
  },
  'support.replied': {
    en: (p) => `Platform support replied to ${p.ticket_number}`,
    ar: (p) => `رد فريق دعم المنصة على ${p.ticket_number}`,
  },
  'support.resolved': {
    en: (p) => `${p.ticket_number} was marked resolved`,
    ar: (p) => `تم وضع علامة "تم الحل" على ${p.ticket_number}`,
  },
};

/** Active members of a workspace holding one of the roles (notification recipients). */
export async function workspaceRecipients(
  tx: Tx,
  workspaceId: string,
  roles: readonly string[],
  excludeUserId?: string,
): Promise<string[]> {
  const rows = await tx.membership.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      role: { in: roles as Prisma.EnumMembershipRoleFilter['in'] },
      user: { status: 'ACTIVE' },
      ...(excludeUserId ? { userId: { not: excludeUserId } } : {}),
    },
    select: { userId: true },
  });
  return [...new Set(rows.map((r) => r.userId))];
}

/**
 * In-app notification for each user, plus an email through the transactional outbox when the
 * user has that category enabled. Call inside the business transaction. The payload holds
 * display data only (references and names), never another party's prices or documents.
 */
export async function notify(
  tx: Tx,
  userIds: string[],
  type: NotificationType,
  payload: Payload,
  opts: { email?: boolean; path: string; webOrigin: string },
): Promise<void> {
  if (userIds.length === 0) return;
  await tx.notification.createMany({
    data: userIds.map((userId) => ({
      userId,
      type,
      // The in-app path (without locale) lets the notification centre link to the resource.
      payload: { ...payload, path: opts.path } as Prisma.InputJsonValue,
    })),
  });
  if (opts.email === false) return;
  const cat = emailCategory(type);
  const users = await tx.user.findMany({
    where: { id: { in: userIds }, status: 'ACTIVE', emailVerifiedAt: { not: null } },
    select: { id: true, email: true, locale: true },
  });
  const prefs = new Map(
    (await tx.notificationPreference.findMany({ where: { userId: { in: userIds } } })).map((p) => [
      p.userId,
      p,
    ]),
  );
  for (const u of users) {
    const p = prefs.get(u.id);
    const on =
      cat === 'rfqs'
        ? (p?.emailRfqs ?? true)
        : cat === 'quotes'
          ? (p?.emailQuotes ?? true)
          : cat === 'messages'
            ? (p?.emailMessages ?? false)
            : true;
    if (!on) continue;
    const locale = u.locale;
    await enqueueEmail(tx, {
      template: 'activity',
      to: u.email,
      locale,
      vars: {
        summary: SUMMARY[type][locale](payload),
        url: `${opts.webOrigin}/${locale}${opts.path}`,
      },
    });
  }
}
